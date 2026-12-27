// Phone-to-phone link (WebRTC) without a server: the whole handshake fits in two QR codes.
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

const te = new TextEncoder(), td = new TextDecoder();
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function packSdp(sdp, id, isAnswer) {
  const g = r => (sdp.match(r) || [])[1], uf = te.encode(g(/a=ice-ufrag:(\S+)/)), pw = te.encode(g(/a=ice-pwd:(\S+)/)), fp = g(/a=fingerprint:sha-256 (\S+)/i).split(':').map(h => parseInt(h, 16));
  let C = [...sdp.matchAll(/a=candidate:\S+ 1 (udp) \d+ (\S+) (\d+) typ host/gi)].map(m => [m[2], +m[3]]);
  const v4 = C.filter(c => /^\d+\.\d+\.\d+\.\d+$/.test(c[0])), md = C.filter(c => /\.local$/.test(c[0])), v6 = C.filter(c => c[0].includes(':'));
  const pr = c => /^192\.168\./.test(c[0]) ? 0 : /^172\.(1[6-9]|2\d|3[01])\./.test(c[0]) ? 1 : /^10\./.test(c[0]) ? 2 : 3; v4.sort((a, b) => pr(a) - pr(b));
  C = [...v4.slice(0, 4), ...(v4.length ? [] : md.slice(0, 2)), ...(v4.length || md.length ? [] : v6.slice(0, 2))];
  const o = [isAnswer ? 2 : 1, id & 255, id >> 8 & 255, uf.length, ...uf, pw.length, ...pw, ...fp, C.length];
  for (const [a, p] of C) {
    if (/^\d+\./.test(a)) o.push(0, ...a.split('.').map(Number)); else { const t = te.encode(a); o.push(1, t.length, ...t); }
    o.push(p >> 8, p & 255);
  }
  return b64(new Uint8Array(o));
}
export function unpackSdp(s) {
  const u = unb64(s); let i = 0; const kind = u[i++], id = u[i++] | u[i++] << 8, str = () => { const n = u[i++], t = td.decode(u.subarray(i, i + n)); i += n; return t; };
  if (kind !== 1 && kind !== 2) throw Error('code'); const uf = str(), pw = str(), fp = [...u.subarray(i, i + 32)].map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':'); i += 32;
  const n = u[i++], C = []; for (let k = 0; k < n; k++) { const t = u[i++], a = t ? str() : [u[i++], u[i++], u[i++], u[i++]].join('.'); C.push([a, u[i++] << 8 | u[i++]]); }
  if (!uf || !pw || C.some(c => !(c[1] > 0))) throw Error('code');
  const sdp = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:' + uf, 'a=ice-pwd:' + pw, 'a=fingerprint:sha-256 ' + fp, 'a=setup:' + (kind === 1 ? 'actpass' : 'active'), 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144',
    ...C.map((c, k) => `a=candidate:${k + 1} 1 udp ${2113937151 - k * 256} ${c[0]} ${c[1]} typ host`), 'a=end-of-candidates', ''].join('\r\n');
  return { kind, id, cands: C.length, desc: { type: kind === 1 ? 'offer' : 'answer', sdp } };
}
const gathered = pc => new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });

class Link { // one link: a reliable channel + a fast channel
  constructor() {
    this.pc = new RTCPeerConnection({ iceServers: [] }); this.open = false; this.lastSeen = 0;
    this.r = this.pc.createDataChannel('r', { negotiated: true, id: 1 }); this.u = this.pc.createDataChannel('u', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    let n = 0; for (const c of [this.r, this.u]) { c.onopen = () => { if (++n === 2) { this.open = true; this.lastSeen = performance.now(); this.onopen?.(); } }; c.onclose = () => this.drop(); c.onmessage = e => { this.lastSeen = performance.now(); let m; if (typeof e.data !== 'string' || e.data.length > 16000) return; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.onmsg?.(m); }; }
    this.pc.onconnectionstatechange = () => { const s = this.pc.connectionState; if (s === 'failed') this.open ? this.drop() : this.onfail?.(); if (s === 'closed') this.drop(); };
  }
  drop() { if (this.dead) return; this.dead = true; const o = this.open; this.open = false; try { this.pc.close(); } catch { } if (o) this.onclose?.(); }
  send(m) { if (this.open && this.r.readyState === 'open') try { this.r.send(JSON.stringify(m)); } catch { } }
  fast(m) { if (this.open && this.u.readyState === 'open' && this.u.bufferedAmount < 20000) try { this.u.send(JSON.stringify(m)); } catch { } }
}
export async function makeInvite() { const l = new Link(); l.id = Math.random() * 65535 | 0; await l.pc.setLocalDescription(await l.pc.createOffer()); await gathered(l.pc); l.code = packSdp(l.pc.localDescription.sdp, l.id, false); return l; }
export async function acceptInvite(code) { const o = unpackSdp(code); if (o.kind !== 1) throw Error('That is not an invite'); const l = new Link(); l.id = o.id; await l.pc.setRemoteDescription(o.desc); await l.pc.setLocalDescription(await l.pc.createAnswer()); await gathered(l.pc); l.code = packSdp(l.pc.localDescription.sdp, o.id, true); return l; }
export async function finishInvite(link, code) { const a = unpackSdp(code); if (a.kind !== 2) throw Error('That is an invite, not a reply code.'); if (a.id !== link.id) throw Error('That reply belongs to an older code. Ask your friend to scan the current one.'); await link.pc.setRemoteDescription(a.desc); }

export function drawQR(cv, text) {
  const q = qrcode(0, 'L'); q.addData(text, 'Byte'); q.make(); const n = q.getModuleCount(), m = 4, k = Math.max(4, Math.floor(720 / (n + 2 * m))), s = (n + 2 * m) * k; cv.width = cv.height = s; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, s, s); c.fillStyle = '#14101c';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) c.fillRect((x + m) * k, (y + m) * k, k, k); return n;
}
// Extracts the payload from a scanned address or from a bare code
export const extractCode = t => { t = String(t).trim(); const p = t.match(/#r=([\w-]{22})$/); if (p) return 'R:' + p[1]; const m = t.match(/#j=([\w-]+)/) || t.match(/^CH:([\w-]+)$/) || t.match(/([\w-]{70,})/); return m ? m[1] : null; };

export class QRScanner {
  constructor(video, onText) { this.v = video; this.cb = onText; this.cv = document.createElement('canvas'); this.on = true; if ('BarcodeDetector' in self) try { this.bd = new BarcodeDetector({ formats: ['qr_code'] }); } catch { } this.loop(); }
  stop() { this.on = false; }
  async loop() {
    await new Promise(r => setTimeout(r, 0)); let k = 0; while (this.on) {
      const v = this.v; if (v.videoWidth) {
        const S = Math.min(v.videoWidth, v.videoHeight), z = k++ % 2 ? .72 : 1, s = S * z, N = Math.min(640, s | 0); this.cv.width = this.cv.height = N; const c = this.cv.getContext('2d', { willReadFrequently: true }); c.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, N, N); let t = null;
        if (this.bd) try { const r = await this.bd.detect(this.cv); t = r[0]?.rawValue; } catch { this.bd = null; }
        if (!t && (!this.bd || k % 3 === 0)) { const d = c.getImageData(0, 0, N, N), r = jsQR(d.data, N, N, { inversionAttempts: 'dontInvert' }); t = r?.data; }
        if (t && this.on) this.cb(t);
      }
      await new Promise(r => setTimeout(r, 90));
    }
  }
}
export const readQR = c => jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data || null;
