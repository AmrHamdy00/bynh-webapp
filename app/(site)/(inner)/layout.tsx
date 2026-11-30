import './inner.css';

/** Every public page except the homepage: content styles of the coded pages (consultations, services, legal…). */
export default function InnerLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
