import { Nav, Footer } from './Chrome';
import Behaviors from './Behaviors';

/** Frame for the coded pages the design doesn't cover: the design's header and footer around the page's content. */
export default function Shell({ current, children }: { current?: string; children: React.ReactNode }) {
  return (
    <>
      <Nav current={current} />
      <main id="main" className="inner">{children}</main>
      <Footer />
      <Behaviors />
    </>
  );
}
