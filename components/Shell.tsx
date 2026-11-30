import { Nav, Footer } from './Chrome';

/** Inner-page frame in the new design: floating nav, main content, footer + phone dock. */
export default function Shell({ children }: { current?: string; children: React.ReactNode }) {
  return (
    <>
      <Nav />
      <main id="main" className="inner">{children}</main>
      <Footer />
    </>
  );
}
