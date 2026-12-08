import Script from 'next/script';

/**
 * Saudi Business Center verification seal ("متجر موثّق"): the official badge with a QR code linking to the
 * site's e-authentication certificate. The token is the one SBC issued for bynh.sa. Loaded after the page is idle,
 * so it never slows the first screen. On a test copy (another address) the seal may say it can't verify that address.
 */
export default function TrustSeal() {
  return (
    <>
      <div className="sbc-verify-seal" data-token="RG9CR0svd21xc0lTYi9pQmVLVzJPQT09" data-position="bottom-left" />
      <Script src="https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/seal.js" strategy="lazyOnload" />
    </>
  );
}
