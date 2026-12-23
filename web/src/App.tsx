import { initApp } from "@freeappstore/sdk";
import { Shell, routeUrl, useCurrentLocation, useSetting, type NavItem, type SettingDefinition } from "@freeappstore/sdk/ui";
import Meter from "./meter/meter.jsx";

export const fas = initApp({ appId: "sound-meter" });

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const nav: NavItem[] = [
  { label: "Sound Meter", href: "/", title: "Sound Meter", icon: <Icon d="M3 18a10 10 0 1 1 18 0M12 14l5-6" /> },
  { label: "History", href: "/history", title: "History · Sound Meter", icon: <Icon d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2" /> },
  { label: "Sound Level Chart", href: "/sound-level-chart", title: "Sound Level Chart · Sound Meter", icon: <Icon d="M3 3v18h18M7 16v-4m5 4V8m5 8V4" /> },
];

const settings: SettingDefinition[] = [
  {
    key: "MAX_DB",
    label: "MAX_DB",
    description: "Upper limit of the dial in dB.",
    type: "slider",
    min: 100,
    max: 180,
    step: 1,
    default: 120,
  },
];

function MeterScreen({ path }: { path: string }) {
  const [maxDb] = useSetting<number>("MAX_DB");
  return <Meter maxDb={maxDb} path={path} />;
}

export default function App() {
  const [location, setLocation] = useCurrentLocation();
  const path = routeUrl(location)?.pathname.replace(/\/+$/, "") || "/";

  function navigate(href: string) {
    window.history.pushState(null, "", href);
    setLocation(href);
  }

  return (
    <Shell
      app={fas}
      appName="sound-meter"
      about="sound-meter is a free app on FreeAppStore."
      nav={nav}
      onNavigate={navigate}
      settings={settings}
    >
      <MeterScreen path={path} />
    </Shell>
  );
}
