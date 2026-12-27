<?php
/* Carpet Horses: helps phones find each other.
 * It passes on short sealed messages and deletes them. The key is only in the host's QR code,
 * so this file can't read the names and connection details inside. See src/seal.js.
 * The game itself runs directly between the phones.
 * No database, no cookies, no stored IP addresses, no log. */
declare(strict_types=1);
error_reporting(0);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const HOST_TTL = 30;    // seconds without a sign of the host before the room disappears
const GUEST_TTL = 25;   // seconds without a sign of the guest before the request disappears
const MAX_ROOMS = 100;   // safety cap for small shared hosting; above it the game offers QR codes
const MAX_WAITING = 6;
const ROOM = '/^[0-9a-f]{20}$/D';               // worked out from the secret, can't be guessed
const SEALED = '/^[A-Za-z0-9_-]{60,1000}$/D';   // encrypted, unreadable here

function out(array $a, int $code = 200): void { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }
function bad(): void { out(['e' => 'bad'], 400); }

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_GAME'] ?? '') !== '1') out(['e' => 'bad'], 405);
$in = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($in)) bad();
$str = function (string $k, string $re) use ($in): string { $v = $in[$k] ?? null; if (!is_string($v) || !preg_match($re, $v)) bad(); return $v; };

$dir = rtrim(sys_get_temp_dir(), '/\\') . '/carpet-horses-' . substr(hash('sha256', __DIR__), 0, 16);
if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) out(['e' => 'disk'], 500);
if (!is_writable($dir)) out(['e' => 'disk'], 500);
$now = time();
$files = glob($dir . '/*.json') ?: [];
foreach ($files as $i => $f) if ($now - (int) @filemtime($f) > 2 * HOST_TTL) { @unlink($f); unset($files[$i]); }

$a = $in['a'] ?? '';
if ($a === 'ping') out(['ok' => 1]);

if ($a === 'new') {
    if (count($files) >= MAX_ROOMS) out(['e' => 'full'], 503);
    $key = bin2hex(random_bytes(16)); $path = $dir . '/' . $str('room', ROOM) . '.json';
    if ($now - (int) @filemtime($path) > HOST_TTL) @unlink($path);
    $h = @fopen($path, 'x'); if (!$h) out(['e' => 'taken'], 409);
    flock($h, LOCK_EX); fwrite($h, json_encode(['k' => hash('sha256', $key), 's' => $now, 'g' => []])); flock($h, LOCK_UN); fclose($h);
    out(['key' => $key]);
}

$room = $str('room', ROOM); $path = "$dir/$room.json";
$h = @fopen($path, 'r+');
$none = function () { usleep(200000); out(['e' => 'none'], 404); };
if (!$h) $none();
flock($h, LOCK_EX);
$r = json_decode((string) stream_get_contents($h), true);
if (!is_array($r) || $now - $r['s'] > HOST_TTL) { @unlink($path); fclose($h); $none(); }
foreach ($r['g'] as $id => $g) if ($now - $g['s'] > GUEST_TTL) unset($r['g'][$id]);
$save = function () use (&$r, $h) { $j = json_encode($r, JSON_UNESCAPED_UNICODE | JSON_FORCE_OBJECT); rewind($h); ftruncate($h, 0); fwrite($h, $j); fflush($h); };
$done = function (array $o, int $c = 200) use ($h) { flock($h, LOCK_UN); fclose($h); out($o, $c); };

if (in_array($a, ['host', 'offer', 'no', 'done', 'close'], true)) { // host
    if (!hash_equals($r['k'], hash('sha256', $str('key', '/^[0-9a-f]{32}$/D')))) $done(['e' => 'key'], 403);
    $r['s'] = $now;
    if ($a === 'close') { @unlink($path); $done(['ok' => 1]); }
    if ($a !== 'host') {
        $id = $str('id', '/^[0-9a-f]{12}$/D'); if (!isset($r['g'][$id])) { $save(); $done(['e' => 'guest'], 404); }
        if ($a === 'offer') $r['g'][$id]['o'] = $str('offer', SEALED);
        if ($a === 'no') { $r['g'][$id] = ['n' => '', 's' => $now, 'k' => $r['g'][$id]['k'], 'x' => 1]; }
        if ($a === 'done') unset($r['g'][$id]);
        $save(); $done(['ok' => 1]);
    }
    $l = []; foreach ($r['g'] as $id => $g) if (empty($g['x'])) $l[] = ['id' => (string) $id, 'n' => $g['n'], 'answer' => $g['a'] ?? null];
    $save(); $done(['g' => $l]);
}

if ($a === 'join') { // guest
    $name = $str('n', SEALED);
    if (count($r['g']) >= MAX_WAITING) $done(['e' => 'queue'], 429);
    $id = bin2hex(random_bytes(6)); $key = bin2hex(random_bytes(16));
    $r['g'][$id] = ['n' => $name, 's' => $now, 'k' => hash('sha256', $key)]; $save(); $done(['id' => $id, 'key' => $key]);
}
if (in_array($a, ['guest', 'answer', 'leave'], true)) {
    $id = $str('id', '/^[0-9a-f]{12}$/D'); $g = $r['g'][$id] ?? null;
    if (!$g) $done(['e' => 'guest'], 404);
    if (!hash_equals($g['k'], hash('sha256', $str('key', '/^[0-9a-f]{32}$/D')))) $done(['e' => 'key'], 403);
    if ($a === 'leave' || !empty($g['x'])) { unset($r['g'][$id]); $save(); $done(['no' => 1]); }
    $r['g'][$id]['s'] = $now; if ($a === 'answer') $r['g'][$id]['a'] = $str('answer', SEALED);
    $save(); $done(['offer' => $g['o'] ?? null]);
}
$done(['e' => 'bad'], 400);
