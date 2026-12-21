<?php
/**
 * Native Mbanji CLI reconciliation adapter. Install privately beside existing CLI
 * jobs, not inside public_html. Default dry-run. Requires an isolated test first.
 * Uses the existing Laravel database and HMAC configuration, never WhatsApp.
 */
declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Modules\Whatsapp\Services\Crm\KiesseMessageMirror;

if (PHP_SAPI !== 'cli') { http_response_code(404); exit(1); }
$options = getopt('', ['app:', 'url:', 'state:', 'pilot-id:', 'all', 'apply', 'init']);
$apply = isset($options['apply']);
$pilot = isset($options['pilot-id']) ? filter_var($options['pilot-id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) : null;
if (($pilot === false) || (($pilot !== null) === isset($options['all'])) || empty($options['app'])) {
    fwrite(STDERR, "Specify --app and exactly one of --pilot-id or --all. Default dry-run.\n"); exit(2);
}
if ($apply && (empty($options['url']) || empty($options['state']))) {
    fwrite(STDERR, "--apply requires an explicit HTTPS URL and a private state path.\n"); exit(2);
}
$appPath = realpath((string)$options['app']);
if (!$appPath) exit(2);
require $appPath . '/vendor/autoload.php';
$app = require $appPath . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

function directoryPhone(?string $s): ?string {
    if (!$s) return null;
    $s = trim($s);
    $digits = preg_replace('/\D/', '', $s);
    if (preg_match('/^9\d{8}$/', $digits)) $digits = '244' . $digits;
    elseif (substr($s, 0, 1) !== '+' && !preg_match('/^2449\d{8}$/', $digits)) return null;
    return preg_match('/^[1-9][0-9]{7,14}$/', $digits) ? '+' . $digits : null;
}
function privateWrite(string $path, array $state): void {
    $temp = tempnam(dirname($path), '.partner-sync-');
    if (!$temp) throw new RuntimeException('state_temp_failed');
    chmod($temp, 0600);
    try {
        if (file_put_contents($temp, json_encode($state, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)) === false ||
            !rename($temp, $path)) throw new RuntimeException('state_write_failed');
    } finally { if (is_file($temp)) @unlink($temp); }
}

$statePath = (string)($options['state'] ?? '');
$lock = null;
try {
    // No state writes during a dry-run; no DB writes in either mode.
    $url = (string)($options['url'] ?? '');
    $scope = $pilot === null ? 'all' : 'pilot:' . $pilot;
    $state = ['scope' => $scope, 'url' => $url, 'items' => []];
    if ($apply) {
        if (!filter_var($url, FILTER_VALIDATE_URL) || parse_url($url, PHP_URL_SCHEME) !== 'https' ||
            parse_url($url, PHP_URL_PATH) !== '/api/kiesse/partner-directory/sync' ||
            parse_url($url, PHP_URL_USER) || parse_url($url, PHP_URL_QUERY)) throw new RuntimeException('invalid_url');
        if (config('kiesse_mirror.enabled') !== true || strlen((string)config('kiesse_mirror.secret')) < 32)
            throw new RuntimeException('mirror_not_configured');
        if (!is_dir(dirname($statePath)) || !is_writable(dirname($statePath)) || is_link($statePath))
            throw new RuntimeException('invalid_state_path');
        umask(0077);
        $lock = fopen($statePath . '.lock', 'c');
        if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) throw new RuntimeException('locked');
        if (is_file($statePath)) {
            $state = json_decode((string)file_get_contents($statePath), true, 512, JSON_THROW_ON_ERROR);
            if (($state['scope'] ?? null) !== $scope || ($state['url'] ?? null) !== $url ||
                !is_array($state['items'] ?? null)) throw new RuntimeException('state_scope_mismatch');
        } elseif (!isset($options['init'])) throw new RuntimeException('state_missing_bootstrap_required');
    }

    // Same role/status fields as KiessePartnerIdentityService; commercial approval
    // intentionally does NOT imply phone possession. Test/demo accounts excluded.
    $query = DB::table('users')->leftJoin('core_roles', 'users.role_id', '=', 'core_roles.id')
        ->whereNull('users.deleted_at')->where('core_roles.name', 'vendor')
        ->where('users.status', 'publish')
        ->select('users.id', 'users.name', 'users.first_name', 'users.last_name',
            'users.email', 'users.phone', 'users.whatsapp_phone', 'core_roles.code as role_code');
    if ($pilot !== null) $query->where('users.id', $pilot);
    $records = [];
    foreach ($query->get() as $user) {
        $email = trim((string)$user->email);
        $role = strtolower((string)$user->role_code);
        if (in_array($role, ['admin','administrator','superadmin'], true) ||
            !filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/\.(test|invalid)$/i', $email)) continue;
        $name = trim((string)$user->name) ?: trim($user->first_name . ' ' . $user->last_name);
        if (!$name || mb_strlen($name) > 160 || preg_match('/[\x00-\x1f\x7f]/', $name)) {
            throw new RuntimeException('invalid_source_name'); // avoid falsely revoking a malformed record
        }
        $phone = directoryPhone($user->whatsapp_phone) ?? directoryPhone($user->phone);
        $records[(int)$user->id] = ['schema_version' => 1, 'mbanji_user_id' => (int)$user->id,
            'name' => $name, 'phone_e164' => $phone, 'email' => $email, 'approval_status' => 'active'];
    }
    $phones = [];
    foreach ($records as $r) if ($r['phone_e164']) $phones[$r['phone_e164']] = ($phones[$r['phone_e164']] ?? 0) + 1;
    $conflicts = 0;
    foreach ($records as &$r) if ($r['phone_e164'] && $phones[$r['phone_e164']] > 1) { $r['phone_e164'] = null; $conflicts++; }
    unset($r);

    // Only IDs previously emitted may be revoked. No assumption that missing
    // pages are deletes; use a successful complete query or abort.
    $activeCount = count($records);
    if (!$apply) { echo json_encode(['dry_run'=>true,'active'=>$activeCount,'conflicting_phones'=>$conflicts]) . PHP_EOL; exit(0); }
    if (!$activeCount && count($state['items']) > 0 && $pilot === null)
        throw new RuntimeException('empty_full_snapshot_manual_review');
    foreach ($state['items'] as $id => $old) {
        if (!isset($records[$id])) $records[$id] = array_merge($old['snapshot'], ['approval_status' => 'revoked']);
    }
    $pending = [];
    foreach ($records as $id => $snapshot) {
        $old = $state['items'][$id] ?? null;
        if (!$old || $old['snapshot'] !== $snapshot) {
            $state['items'][$id] = ['snapshot' => $snapshot, 'revision' => ($old['revision'] ?? 0) + 1, 'acked' => 0];
        }
        $item = $state['items'][$id];
        if ($item['acked'] === 0 || time() - $item['acked'] >= 86400) $pending[$id] = $item;
    }
    privateWrite($statePath, $state); // persist revision before network request
    // Revocations first to release directory phone associations before new approvals.
    uasort($pending, static function ($a, $b) { return ($a['snapshot']['approval_status'] === 'active') <=> ($b['snapshot']['approval_status'] === 'active'); });
    $applied = 0; $failed = 0;
    foreach ($pending as $id => $item) {
        try {
            $body = json_encode(array_merge($item['snapshot'], ['revision' => $item['revision']]),
                JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $timestamp = (string)time();
            $signature = KiesseMessageMirror::signature($body, $timestamp, (string)config('kiesse_mirror.secret'));
            $response = Http::withOptions(['allow_redirects' => false])->connectTimeout(3)->timeout(10)
                ->withHeaders(['x-kiesse-timestamp' => $timestamp, 'x-kiesse-signature' => $signature])
                ->withBody($body, 'application/json')->post($url);
            if (!$response->successful() || !in_array($response->json('result'), ['applied','duplicate'], true) ||
                (string)$response->json('revision') !== (string)$item['revision']) { $failed++; continue; }
            $state['items'][$id]['acked'] = time();
            privateWrite($statePath, $state);
            $applied++;
        } catch (Throwable $e) { $failed++; }
    }
    echo json_encode(['active'=>$activeCount,'conflicting_phones'=>$conflicts,'acknowledged'=>$applied,'pending_retry'=>$failed]) . PHP_EOL;
    exit($failed ? 1 : 0);
} catch (Throwable $e) {
    // Do not log credentials, payloads, or database errors.
    fwrite(STDERR, "Partner directory reconciliation failed; inspect securely.\n"); exit(1);
} finally {
    if (is_resource($lock)) { flock($lock, LOCK_UN); fclose($lock); }
}
