// The account's Gemini keys for every screen that uses AI: asked for once a page, forgotten when
// the teacher signs out.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { COUNTED, currentKeys, forgetDeviceKeys, setAccountKeys, type Keys } from "@/lib/ai/keys";
import { myAiKeys, saveMyAiKeys } from "@/lib/ai/keys.functions";

let asked: Promise<void> | null = null;
let ready = false;
let watching = false;

async function ask(load: () => Promise<string[]>): Promise<void> {
  try {
    if (!watching) {
      watching = true;
      supabase.auth.onAuthStateChange((event) => {
        if (event !== "SIGNED_OUT") return;
        asked = null;
        ready = false;
        setAccountKeys(null);
      });
    }
    // a student's page has no session of this kind: nothing to ask
    const { data } = await supabase.auth.getSession();
    if (data.session) setAccountKeys(await load());
  } catch {
    // no network: the next screen asks again, keys of this browser go on
    asked = null;
  } finally {
    ready = true;
    setTimeout(() => window.dispatchEvent(new Event(COUNTED)));
  }
}
const subscribe = (tell: () => void) => {
  window.addEventListener(COUNTED, tell);
  window.addEventListener("storage", tell);
  return () => {
    window.removeEventListener(COUNTED, tell);
    window.removeEventListener("storage", tell);
  };
};
const look = () => JSON.stringify({ ...currentKeys(), ready });

export function useGeminiKeys() {
  const load = useServerFn(myAiKeys);
  const send = useServerFn(saveMyAiKeys);
  useEffect(() => {
    asked ??= ask(() => load());
  }, [load]);
  const text = useSyncExternalStore(
    subscribe,
    look,
    () => '{"keys":[],"where":null,"ready":false}',
  );
  const state = useMemo(() => JSON.parse(text) as Keys & { ready: boolean }, [text]);
  /** Kept with the account from now on, not in this browser. */
  const save = useCallback(
    async (keys: readonly string[]) => {
      const list = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
      await send({ data: { keys: list } });
      setAccountKeys(list);
      forgetDeviceKeys();
    },
    [send],
  );
  return { ...state, save };
}
