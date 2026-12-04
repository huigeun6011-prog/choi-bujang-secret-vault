const accessName = '__Host-aleph_access';
const refreshName = '__Host-aleph_refresh';

export function getSessionCookies(request) {
  const cookies = request.headers?.cookie?.split(';') ?? [];
  const read = name => cookies.find(cookie => cookie.trimStart().startsWith(`${name}=`))
    ?.trim().slice(name.length + 1);
  return { access: read(accessName), refresh: read(refreshName) };
}

export function setSessionCookies(response, session) {
  const cookie = (name, value, age) =>
    `${name}=${encodeURIComponent(value ?? '')}; Max-Age=${age}; Path=/; HttpOnly; Secure; SameSite=Strict`;
  response.setHeader('Set-Cookie', [
    cookie(accessName, session?.access_token, session?.expires_in ?? 0),
    cookie(refreshName, session?.refresh_token, session ? 7 * 24 * 60 * 60 : 0),
  ]);
}

export function isAppOrigin(request, publicAppUrl) {
  return request.headers?.origin === new URL(publicAppUrl).origin;
}
