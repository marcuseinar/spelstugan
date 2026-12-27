// Pretend friends, for the scripts that use a running copy of the app. BASE says where it runs.
export const BASE = new URL(process.env.BASE).origin;

export const post = async (path, body, cookie = '') => {
  const response = await fetch(`${BASE}/api/groups${path}`, { method: 'POST', headers: { origin: BASE, cookie }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path || '/'} answered ${response.status}: ${await response.text()}`);
  return { ...(await response.json()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
};

export const connect = (id, cookie) => {
  const socket = new WebSocket(`${BASE.replace('http', 'ws')}/api/groups/${id}/live`, { headers: { origin: BASE, cookie } });
  const inbox = [];
  let wake = () => {};
  socket.onmessage = ({ data }) => (inbox.push(JSON.parse(data)), wake());
  return {
    send: (command) => socket.send(JSON.stringify(command)),
    closed: new Promise((resolve) => (socket.onclose = ({ code }) => resolve(code))),
    next: async (type) => {
      for (;;) {
        const at = inbox.findIndex((event) => event.type === type);
        if (at >= 0) return inbox.splice(0, at + 1).at(-1);
        await new Promise((resolve) => (wake = resolve));
      }
    },
  };
};

/** Makes a browser theirs. The cookie is what `post` gave when they came in. */
export const signIn = (context, cookie) => {
  const [name, value] = cookie.split('=');
  return context.addCookies([{ name, value, url: BASE.replace('http:', 'https:'), httpOnly: true, secure: true, sameSite: 'Strict' }]);
};
