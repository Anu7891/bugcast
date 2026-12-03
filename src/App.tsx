import { useEffect } from 'react';
import { DemoShop } from './demo/DemoShop';
import { ReportPage } from './report/ReportPage';
import { ReportsList } from './report/ReportsList';
import { useRoute } from './router';
import { ScanPage } from './scan/ScanPage';
import { BugCastWidget } from './widget/BugCastWidget';

export default function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = route.name === 'shop' ? 'Fernwood · BugCast demo' : 'BugCast';
    window.scrollTo(0, 0);
  }, [route.name]);

  if (route.name === 'scan') return <ScanPage />;
  if (route.name === 'reports') return <ReportsList />;
  if (route.name === 'report') return <ReportPage id={route.id} />;
  return (
    <>
      <DemoShop />
      <BugCastWidget />
    </>
  );
}
