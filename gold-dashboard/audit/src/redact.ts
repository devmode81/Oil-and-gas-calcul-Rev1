// Defensive redaction. The published files hold no secrets (checked when this console was built), but anything
// shaped like a credential is masked before display so the console can never surface one by accident.
const SECRET_KEY = /^(api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|secret|client[_-]?secret|password|passwd|authorization|auth|service[_-]?role|x-gold-key|gold_refresh_key)$/i;
const SECRET_VALUE = /(eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,})|(sbp_[A-Za-z0-9]{20,})|(sb_secret_[A-Za-z0-9_-]{10,})|(sk_(live|test)_[A-Za-z0-9]{10,})|((api[_-]?key|token|secret)=[^&\s"]{8,})/i;
export const MASK = '«redacted»';

export function redact(input: unknown): { value: unknown; paths: string[] } {
  const paths: string[] = [];
  const walk = (v: unknown, path: string): unknown => {
    if (typeof v === 'string') {
      if (SECRET_VALUE.test(v)) { paths.push(path); return MASK; }
      return v;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${path}[${i}]`));
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${k}` : k;
        if (SECRET_KEY.test(k)) { paths.push(p); out[k] = MASK; } else out[k] = walk(x, p);
      }
      return out;
    }
    return v;
  };
  return { value: walk(input, ''), paths };
}
