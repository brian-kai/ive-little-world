// Zero-dependency deterministic property-based testing library with minimal shrinking.

export function createRng(seed = 20261201) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function genInt(min, max) {
  return (rng) => min + Math.floor(rng() * (max - min + 1));
}

export function genFloat(min, max) {
  return (rng) => min + rng() * (max - min);
}

export function genBool(p = 0.5) {
  return (rng) => rng() < p;
}

export function genOneOf(items) {
  return (rng) => items[Math.floor(rng() * items.length)];
}

const DEFAULT_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 _-.,!?";

export function genString({
  minLen = 0,
  maxLen = 40,
  alphabet = DEFAULT_ALPHABET
} = {}) {
  return (rng) => {
    const len = minLen + Math.floor(rng() * (maxLen - minLen + 1));
    let out = "";
    for (let i = 0; i < len; i += 1) {
      out += alphabet[Math.floor(rng() * alphabet.length)];
    }
    return out;
  };
}

export function genArray(itemGen, minLen = 0, maxLen = 20) {
  return (rng) => {
    const len = minLen + Math.floor(rng() * (maxLen - minLen + 1));
    const out = new Array(len);
    for (let i = 0; i < len; i += 1) {
      out[i] = itemGen(rng);
    }
    return out;
  };
}

const BIDI_ZERO_WIDTH_CHARS = [
  "\u200B", "\u200C", "\u200D", "\u200E", "\u200F",
  "\u202A", "\u202B", "\u202C", "\u202D", "\u202E",
  "\u2060", "\u2066", "\u2067", "\u2068", "\u2069", "\uFEFF"
];

export function genUnicodeWithBidi(baseStrGen) {
  return (rng) => {
    const base = typeof baseStrGen === "function" ? baseStrGen(rng) : String(baseStrGen);
    let out = "";
    for (const ch of base) {
      if (rng() < 0.45) {
        out += BIDI_ZERO_WIDTH_CHARS[Math.floor(rng() * BIDI_ZERO_WIDTH_CHARS.length)];
      }
      out += ch;
    }
    if (rng() < 0.45) {
      out += BIDI_ZERO_WIDTH_CHARS[Math.floor(rng() * BIDI_ZERO_WIDTH_CHARS.length)];
    }
    return out;
  };
}

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

export function genSafeId(minLen = 16, maxLen = 64) {
  return genString({ minLen, maxLen, alphabet: ID_ALPHABET });
}

export function genYouTubeId() {
  return genString({ minLen: 11, maxLen: 11, alphabet: ID_ALPHABET });
}

export function genIsoDate(minYear = 1970, maxYear = 2035) {
  return (rng) => {
    const y = minYear + Math.floor(rng() * (maxYear - minYear + 1));
    const m = 1 + Math.floor(rng() * 12);
    const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = 1 + Math.floor(rng() * maxDay);
    return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
}

export function genUrl(
  hosts = ["atelier.example", "127.0.0.1:3000", "ive.example.org"],
  paths = ["/", "/members/yujin", "/concerts", "/api/letters"]
) {
  return (rng) => {
    const scheme = rng() < 0.7 ? "https" : "http";
    const host = hosts[Math.floor(rng() * hosts.length)];
    const p = paths[Math.floor(rng() * paths.length)];
    return `${scheme}://${host}${p}`;
  };
}

function* shrinkValue(val) {
  if (typeof val === "number" && Number.isFinite(val) && val !== 0) {
    yield 0;
    const step = Math.trunc(val / 2);
    if (step !== val && step !== 0) yield step;
    if (val > 0) yield val - 1;
    if (val < 0) yield val + 1;
  } else if (typeof val === "string" && val.length > 0) {
    yield "";
    if (val.length > 1) {
      yield val.slice(0, Math.floor(val.length / 2));
      yield val.slice(Math.floor(val.length / 2));
      yield val.slice(0, val.length - 1);
      yield val.slice(1);
    }
  } else if (Array.isArray(val) && val.length > 0) {
    yield [];
    if (val.length > 1) {
      yield val.slice(0, Math.floor(val.length / 2));
      yield val.slice(Math.floor(val.length / 2));
      yield val.slice(0, val.length - 1);
    }
  } else if (val && typeof val === "object") {
    for (const key of Object.keys(val)) {
      for (const smaller of shrinkValue(val[key])) {
        yield { ...val, [key]: smaller };
      }
    }
  }
}

export async function forAll(name, genFn, propFn, options = {}) {
  const { runs = 200, seed = 20261201, maxShrinks = 25, shrink = true } = options;
  const rng = createRng(seed);

  for (let i = 0; i < runs; i += 1) {
    const input = genFn(rng);
    let failedError = null;
    try {
      const ok = await propFn(input, i, rng);
      if (ok === false) {
        failedError = new Error("Property returned false");
      }
    } catch (err) {
      failedError = err;
    }

    if (failedError) {
      let minimal = input;
      let shrinkCount = 0;
      let improved = shrink;
      while (improved && shrinkCount < maxShrinks) {
        improved = false;
        for (const candidate of shrinkValue(minimal)) {
          shrinkCount += 1;
          try {
            const ok = await propFn(candidate, i, rng);
            if (ok === false) {
              minimal = candidate;
              failedError = new Error("Property returned false");
              improved = true;
              break;
            }
          } catch (err) {
            minimal = candidate;
            failedError = err;
            improved = true;
            break;
          }
          if (shrinkCount >= maxShrinks) break;
        }
      }

      const counterexampleStr = JSON.stringify(minimal, (_k, v) =>
        typeof v === "bigint" ? v.toString() : v
      );
      const err = new Error(
        `Property "${name}" falsified on trial ${i + 1}/${runs} (seed=${seed}).\nCounterexample: ${counterexampleStr}\nReason: ${failedError.message}`
      );
      err.cause = failedError;
      throw err;
    }
  }
}
