import Behaviors from '@/components/Behaviors';
import './inner.css';

/** Every public page except the homepage: content styles and page behaviours (menu, dock, FAQ, forms, motion). */
export default function InnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Behaviors />
    </>
  );
}
