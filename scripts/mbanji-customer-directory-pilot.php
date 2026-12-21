<?php
/**
 * Pilot-only projection from native Mbanji registration and identity audit.
 * No account creation, login, WhatsApp, booking or payment operations.
 * Install outside public_html only on the isolated Mbanji dev environment.
 */
declare(strict_types=1);
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Modules\Whatsapp\Services\Auth\IdentityService;
use Modules\Whatsapp\Services\Crm\KiesseMessageMirror;
if (PHP_SAPI !== 'cli') { http_response_code(404); exit(1); }
$o = getopt('', ['app:', 'pilot-id:', 'pilot-phone:', 'url:', 'preview-host:', 'state:', 'apply', 'init']);
$id = filter_var($o['pilot-id'] ?? '', FILTER_VALIDATE_INT, ['options'=>['min_range'=>1,'max_range'=>2147483647]]);
$phone = (string)($o['pilot-phone'] ?? '');
$apply = isset($o['apply']);
if (!$id || !preg_match('/^\+[1-9][0-9]{7,14}$/D', $phone) || empty($o['app'])) {
    fwrite(STDERR, "Require dev app, official pilot id and E.164 pilot phone. Default dry-run.\n"); exit(2);
}
$root = realpath((string)$o['app']);
if (!$root || !is_file($root . '/bootstrap/app.php')) exit(2);
require $root . '/vendor/autoload.php';
$app = require $root . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
function writeState(string $path, array $state): void {
    $tmp = tempnam(dirname($path), '.customer-sync-');
    if (!$tmp) throw new RuntimeException('state_temp_failed');
    chmod($tmp, 0600);
    try {
        if (file_put_contents($tmp,json_encode($state,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE))===false ||
            !rename($tmp,$path)) throw new RuntimeException('state_write_failed');
    } finally {if(is_file($tmp)) @unlink($tmp);}
}
$lock = null;
try {
    // Read-only Mbanji registration profile. Do not call userForPhone: that method may save a link.
    $u = DB::table('users')->leftJoin('core_roles','users.role_id','=','core_roles.id')
      ->where('users.id',$id)->select('users.id','users.name','users.first_name','users.last_name',
        'users.email','users.phone','users.whatsapp_phone','users.email_verified_at',
        'users.status','users.deleted_at','core_roles.name as role_name')->first();
    if (!$u || !in_array(strtolower((string)$u->role_name),['customer','vendor'],true))
        throw new RuntimeException('pilot_account_not_eligible');
    $registeredPhone = IdentityService::normalizePhone((string)$u->whatsapp_phone);
    if ($registeredPhone && '+' . $registeredPhone !== $phone)
        throw new RuntimeException('pilot_phone_changed_review');
    $name = trim((string)$u->name) ?: trim($u->first_name . ' ' . $u->last_name);
    if (!$name || mb_strlen($name)>160 || preg_match('/[\x00-\x1f\x7f]/',$name)) throw new RuntimeException('invalid_name');
    $email = filter_var((string)$u->email,FILTER_VALIDATE_EMAIL) ?: null;
    // Reference the same native auth audit algorithm; no credential leaves Mbanji.
    $key = (string)config('app.key');
    $key = str_starts_with($key,'base64:') ? base64_decode(substr($key,7),true) : $key;
    if (!is_string($key) || strlen($key)<16) throw new RuntimeException('invalid_audit_key');
    $hash = hash_hmac('sha256',substr($phone,1),$key);
    $audit = DB::table('kiesse_auth_logs')->where('user_id',$id)->where('phone_hash',$hash)
      ->where('outcome','verified')->exists();
    // A stored phone or a "created" audit alone does not establish a verified link.
    $matching = DB::table('users')->whereNull('deleted_at')->whereNotNull('whatsapp_phone')
      ->select('id','whatsapp_phone')->get()->filter(static fn($r)=>IdentityService::normalizePhone($r->whatsapp_phone)===substr($phone,1));
    $verified = $registeredPhone===substr($phone,1) && $audit && $matching->count()===1
      && (int)$matching->first()->id===$id;
    $status = $u->deleted_at || $u->status!=='publish' ? 'revoked' :
      ($u->email_verified_at && $verified ? 'active' : 'pending');
    $snapshot=['schema_version'=>1,'event_type'=>'customer_directory','mbanji_user_id'=>$id,
      'name'=>$name,'phone_e164'=>$registeredPhone===''?null:$phone,'email'=>$email,
      'account_status'=>$status,'phone_verified'=>$verified && $status==='active'];
    if (!$apply) {
        // Never print the customer's name, phone, email or identity audit hash.
        echo json_encode(['dry_run'=>true,'pilot_found'=>true,'account_status'=>$status,
          'verified_phone'=>$snapshot['phone_verified'],'ambiguous_phone'=>$matching->count()>1]).PHP_EOL;
        exit(0);
    }
    $url=(string)($o['url']??''); $host=(string)($o['preview-host']??''); $statePath=(string)($o['state']??'');
    // Explicit admin-approved preview hostname; forbid production and redirects.
    if (!$host || !filter_var($url,FILTER_VALIDATE_URL) || parse_url($url,PHP_URL_SCHEME)!=='https'
      || parse_url($url,PHP_URL_HOST)!==$host || in_array(strtolower($host),['crm.mbanji.ao','mbanji.ao','www.mbanji.ao'],true)
      || parse_url($url,PHP_URL_PATH)!=='/api/kiesse/customer-directory/sync'
      || parse_url($url,PHP_URL_USER) || parse_url($url,PHP_URL_QUERY) || parse_url($url,PHP_URL_FRAGMENT))
        throw new RuntimeException('preview_url_required');
    if (config('kiesse_mirror.enabled')!==true || strlen((string)config('kiesse_mirror.secret'))<32)
        throw new RuntimeException('mirror_disabled');
    if (!$statePath || !is_dir(dirname($statePath)) || !is_writable(dirname($statePath)) || is_link($statePath))
        throw new RuntimeException('private_state_required');
    umask(0077);
    $lock=fopen($statePath.'.lock','c');
    if (!$lock || !flock($lock,LOCK_EX|LOCK_NB)) throw new RuntimeException('locked');
    $scope=hash('sha256',$id.'|'.$phone.'|'.$url);
    $state=['scope'=>$scope,'revision'=>0,'snapshot'=>null,'acked'=>0];
    if (is_file($statePath)){
        $state=json_decode((string)file_get_contents($statePath),true,512,JSON_THROW_ON_ERROR);
        if (($state['scope']??null)!==$scope || !is_int($state['revision']??null) || $state['revision']<1)
            throw new RuntimeException('state_scope_mismatch');
    } elseif (!isset($o['init'])) throw new RuntimeException('state_missing');
    if ($state['snapshot']!==$snapshot) {
        $state['revision']++;$state['snapshot']=$snapshot;$state['acked']=0;
        writeState($statePath,$state);
    }
    if ($state['acked'] && time()-$state['acked']<86400) {echo "Already synchronized.\n";exit(0);}
    $body=json_encode(array_merge($snapshot,['revision'=>$state['revision']]),JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    $ts=(string)time();
    $signature=KiesseMessageMirror::signature($body,$ts,(string)config('kiesse_mirror.secret'));
    $response=Http::withOptions(['allow_redirects'=>false])->connectTimeout(3)->timeout(10)
        ->withHeaders(['x-kiesse-timestamp'=>$ts,'x-kiesse-signature'=>$signature])
        ->withBody($body,'application/json')->post($url);
    if (!$response->successful() || !in_array($response->json('result'),['applied','duplicate'],true)
      || (string)$response->json('revision')!==(string)$state['revision'])
        throw new RuntimeException('not_acknowledged_retry_same_revision');
    $state['acked']=time();writeState($statePath,$state);
    echo json_encode(['acknowledged'=>true,'account_status'=>$status,'verified_phone'=>$snapshot['phone_verified']]).PHP_EOL;
} catch (Throwable $e) {
    // Avoid printing PII or credential-bearing exceptions.
    fwrite(STDERR,"Customer directory pilot reconciliation failed; inspect privately.\n"); exit(1);
} finally {if(is_resource($lock)){flock($lock,LOCK_UN);fclose($lock);}}
