import { createContext, type ReactNode, useContext } from 'react';

// #576: the banners every page shares (load error, storage warning, save notice, sync status, new records and the
// local draft card). App builds them once and provides them; each page decides where they sit through PageFrame.
const Chrome = createContext<ReactNode>(null);
export const PageChrome = Chrome.Provider;

/**
 * A page's header, then the shared banners, then its content. A page that draws its own header inside (`own`)
 * puts the banners after its content instead.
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
      {children}
      {chrome}
    </>
  ) : (
    <>
      {header}
      {chrome}
      {children}
    </>
  );
}
