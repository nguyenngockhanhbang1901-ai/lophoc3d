import { createContext, useContext, useState, type ReactNode } from 'react';
import { Check, KeyRound } from 'lucide-react';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { useGeminiKeys } from './ai/use-keys';

/** Where a browser kept the key before keys belonged to the account; still read (lib/ai/keys.ts). */
export const AI_KEY_STORAGE = 'lesson-ai-gemini-key';
const AiKeyContext = createContext({ apiKey: '', setApiKey: (_value: string) => {}, saved: false, save: () => {} });
export function LessonAiKeyProvider({ children }: { children: ReactNode }) {
  const { keys, save: keep } = useGeminiKeys();
  /** null: what the account has */
  const [typed, setApiKey] = useState<string | null>(null);
  const apiKey = typed ?? keys[0] ?? '';
  const saved = typed === null && keys.length > 0;
  const save = () => {
    if (typed === null) return;
    const value = typed.trim();
    void keep(value ? [value, ...keys.slice(1).filter(key => key !== value)] : keys.slice(1)).then(() => setApiKey(null)).catch(() => { /* stays unsaved: the button still says "Lưu" */ });
  };
  return <AiKeyContext.Provider value={{ apiKey, setApiKey, saved, save }}>{children}</AiKeyContext.Provider>;
}
export const useLessonAiKey = () => useContext(AiKeyContext);
export function LessonAiKeyControl() {
  const { apiKey, setApiKey, saved, save } = useLessonAiKey();
  return <label className="lesson-ai-key" title="API key Gemini của giáo viên"><KeyRound size={16} /><Input type="password" aria-label="API key Gemini của giáo viên" placeholder="API key Gemini" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save(); } }} /><Button type="button" size="sm" variant={saved ? 'ghost' : 'secondary'} className="lesson-ai-key-save" title="Lưu API key vào tài khoản" aria-label={saved ? 'Đã lưu API key vào tài khoản' : 'Lưu API key vào tài khoản'} onClick={save}>{saved ? <><Check />Đã lưu</> : 'Lưu'}</Button></label>;
}
