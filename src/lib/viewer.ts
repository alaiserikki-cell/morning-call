// Anonymous viewer id in a cookie, so actions from the same person can be grouped without a login.
export function viewerId() {
  const m = document.cookie.match(/(?:^|; )mc_viewer=([^;]+)/);
  if (m) return m[1];
  const id = crypto.randomUUID();
  document.cookie = `mc_viewer=${id}; path=/; max-age=31536000; samesite=lax`;
  return id;
}
