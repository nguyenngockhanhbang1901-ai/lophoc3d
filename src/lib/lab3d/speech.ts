// Browser only: Vietnamese speech to text with what the browser has built in (Chrome is the one
// that works well; it needs the network). The microphone is on only while the button says so.
interface Alternative {
  transcript: string;
}
interface HeardEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<Alternative> & { isFinal: boolean }>;
}
interface Recogniser {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: HeardEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type Maker = new () => Recogniser;
const maker = (): Maker | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const canListen = () => !!maker();

const WHY: Record<string, string> = {
  "not-allowed":
    "Trình duyệt chưa được phép dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ web để cho phép.",
  "service-not-allowed": "Trình duyệt này không cho dùng nhận giọng nói. Hãy mở web bằng Chrome.",
  "audio-capture": "Máy này không có micro hoặc micro đang bận.",
  network: "Nhận giọng nói cần có mạng. Bạn vẫn gõ lệnh được.",
  "language-not-supported": "Trình duyệt này chưa nghe được tiếng Việt. Hãy mở web bằng Chrome.",
};

export interface Listening {
  stop: () => void;
}
/**
 * Listens until stopped (`keep`) or for one sentence. `heard` gets every way the sentence may have
 * been said, the likeliest first; `partly` the words so far.
 */
export function listen(on: {
  keep: boolean;
  heard: (ways: string[]) => void;
  partly: (text: string) => void;
  ended: (why: string | null) => void;
}): Listening {
  const Make = maker();
  if (!Make) {
    on.ended("Trình duyệt này không nhận được giọng nói. Hãy mở web bằng Chrome, hoặc gõ lệnh.");
    return { stop: () => undefined };
  }
  let stopped = false;
  let failed: string | null = null;
  let quick = 0;
  let begun = 0;
  const r = new Make();
  r.lang = "vi-VN";
  r.continuous = on.keep;
  r.interimResults = true;
  r.maxAlternatives = 5;
  r.onresult = (e) => {
    let words = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const one = e.results[i]!;
      if (one.isFinal) {
        const ways = Array.from({ length: one.length }, (_, k) => one[k]!.transcript.trim()).filter(
          Boolean,
        );
        if (ways.length) on.heard(ways);
      } else words += one[0]!.transcript;
    }
    on.partly(words.trim());
  };
  r.onerror = (e) => {
    // silence and our own stop are no faults
    if (e.error === "no-speech" || e.error === "aborted") return;
    failed = WHY[e.error] ?? "Micro bị ngắt, hãy bấm lại.";
  };
  r.onend = () => {
    on.partly("");
    // the browser ends by itself after a silence: go on, unless it ends at once again and again
    quick = performance.now() - begun < 700 ? quick + 1 : 0;
    if (on.keep && !stopped && !failed && quick < 4) {
      begun = performance.now();
      try {
        r.start();
        return;
      } catch {
        /* told below */
      }
    }
    on.ended(stopped ? null : (failed ?? (on.keep ? "Micro đã dừng, bấm lại để nói tiếp." : null)));
  };
  begun = performance.now();
  try {
    r.start();
  } catch {
    on.ended("Không bật được micro, hãy thử lại.");
  }
  return {
    stop: () => {
      stopped = true;
      r.stop();
    },
  };
}
