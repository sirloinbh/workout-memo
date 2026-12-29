import { createContext, type ReactNode, useContext } from 'react';

// #576: the banners every page shares: the load error, and the rest (storage warning, save notice, sync status, new
// records and the local draft card). App builds them once and provides them; PageFrame decides where they sit.
const Chrome = createContext<{ error: ReactNode; rest: ReactNode }>({ error: null, rest: null });
export const PageChrome = Chrome.Provider;

/**
 * A page's header, then the shared banners, then its content. A page that draws its own header inside (`own`)
 * puts them after its content instead, except the load error (#736): it explains what is missing below it.
 */
export function PageFrame({
  header,
  own = false,
  children,
}: {
  header?: ReactNode;
  own?: boolean;
  children: ReactNode;
}) {
  const chrome = useContext(Chrome);
  return own ? (
    <>
      {chrome.error}
      {children}
      {chrome.rest}
    </>
  ) : (
    <>
      {header}
      {chrome.error}
      {chrome.rest}
      {children}
    </>
  );
}
