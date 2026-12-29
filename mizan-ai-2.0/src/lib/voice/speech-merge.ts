/**
 * Deduplicates and merges Web Speech API recognition results cleanly across
 * desktop browsers (Chrome/Edge/Safari) and Android browsers (Samsung Internet,
 * Chrome Android), where `event.results` frequently re-emits cumulative or
 * overlapping `isFinal` prefixes on every word.
 */

export interface SpeechResultLike {
  0?: { transcript?: string };
  isFinal?: boolean;
}

function normalizeToken(word: string): string {
  return word
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[.,?!؟،:;()[\]{}"'«»]/g, "")
    .trim();
}

/**
 * Merges two speech segments while eliminating:
 * 1) Full cumulative prefix re-emissions ("بدي" -> "بدي اعرف" -> "بدي اعرف منك")
 * 2) Exact repeated tails ("بدي اعرف" + "بدي اعرف")
 * 3) Sliding-window word overlaps ("السلام عليكم بدي" + "بدي اعرف منك" -> "السلام عليكم بدي اعرف منك")
 */
export function mergeSpeechText(accumulated: string, incoming: string): string {
  const acc = accumulated.replace(/\s+/g, " ").trim();
  const next = incoming.replace(/\s+/g, " ").trim();
  if (!acc) return next;
  if (!next) return acc;

  const accWords = acc.split(" ");
  const nextWords = next.split(" ");
  const accNorm = accWords.map(normalizeToken);
  const nextNorm = nextWords.map(normalizeToken);

  // Case 1: Incoming starts with the entire accumulated phrase (Android cumulative final)
  if (
    nextNorm.length >= accNorm.length &&
    accNorm.every((w, idx) => w === nextNorm[idx])
  ) {
    return next;
  }

  // Case 2: Accumulated already ends with the entire incoming phrase (duplicate emit)
  if (
    accNorm.length >= nextNorm.length &&
    nextNorm.every((w, idx) => w === accNorm[accNorm.length - nextNorm.length + idx])
  ) {
    return acc;
  }

  // Case 3: Incoming is a suffix of accumulated already repeated earlier
  // Find the longest suffix of accWords matching a prefix of nextWords
  const maxOverlap = Math.min(accNorm.length, nextNorm.length);
  for (let overlap = maxOverlap; overlap >= 1; overlap--) {
    let matches = true;
    for (let i = 0; i < overlap; i++) {
      if (accNorm[accNorm.length - overlap + i] !== nextNorm[i]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      const remaining = nextWords.slice(overlap);
      return remaining.length > 0 ? `${acc} ${remaining.join(" ")}` : acc;
    }
  }

  return `${acc} ${next}`;
}

export function mergeSpeechResults(results: ArrayLike<SpeechResultLike>): {
  finals: string;
  interim: string;
  combined: string;
} {
  let finals = "";
  let interim = "";

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const txt = (res?.[0]?.transcript || "").replace(/\s+/g, " ").trim();
    if (!txt) continue;

    if (res?.isFinal) {
      finals = mergeSpeechText(finals, txt);
    } else {
      interim = mergeSpeechText(interim, txt);
    }
  }

  const combined = mergeSpeechText(finals, interim);
  return { finals, interim, combined };
}
