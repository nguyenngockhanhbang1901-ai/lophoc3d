// A student's sign-in from a page. A class signing in together can find the server busy: the page
// asks again by itself instead of telling every student that it failed. A wrong password, a locked
// account or another device is said at once.
import { getDeviceId } from "./device-id";
import { untilAnswered } from "./request";

export async function signInPatiently<T>(
  login: (o: { data: { username: string; password: string; deviceId?: string } }) => Promise<T>,
  username: string,
  password: string,
): Promise<T> {
  const deviceId = await getDeviceId();
  return untilAnswered(() => login({ data: { username, password, deviceId } }), {
    ms: 25_000,
    tries: 6,
    wait: 1_500 + Math.random() * 1_500,
  });
}
