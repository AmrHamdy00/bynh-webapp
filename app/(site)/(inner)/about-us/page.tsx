import DesignPage from '@/components/design/pages';
import { pageMeta } from '@/lib/seo';
export const generateMetadata = () => pageMeta('/about-us/');
export default function Page() { return <DesignPage path="/about-us/" />; }
