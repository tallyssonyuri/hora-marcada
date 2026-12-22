/** Para onde voltar depois do Google ou do e-mail. Vai em cookie, para o link secreto não passar por fora. */
export const returnTo = (path: string) => {
  document.cookie = `voltar=${encodeURIComponent(path)}; path=/auth; max-age=3600; samesite=lax`;
};
