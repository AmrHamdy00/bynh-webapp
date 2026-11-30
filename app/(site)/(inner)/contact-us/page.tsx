import DesignPage from '@/components/design/pages';
import { pageMeta } from '@/lib/seo';
export const generateMetadata = () => pageMeta('/contact-us/');
export default function Page() { return <DesignPage path="/contact-us/" />; }
