import Link from "next/link";
import InteractiveSample from "../components/InteractiveSample";
import {
  MapPinned,
  ScanLine,
  ChartNoAxesCombined,
  ArrowUpRight,
  Scan,
} from "lucide-react";

export const dynamic = "force-static";

const workflows = [
  {
    href: "/map",
    title: "Measure a boundary",
    description: "Draw a parcel or enter coordinates to calculate its area.",
    icon: MapPinned,
  },
  {
    href: "/change",
    title: "Compare two dates",
    description:
      "See where predicted land cover changed between aligned scenes.",
    icon: ScanLine,
  },
  {
    href: "/overview",
    title: "Explore your activity",
    description: "Review recent runs, coverage charts and model use.",
    icon: ChartNoAxesCombined,
  },
];

export default function Home() {
  return (
    <div className="home-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <Scan size={17} /> Satellite land analysis
          </div>
          <h1>
            See the land.
            <br />
            <em>Track change.</em>
          </h1>
          <p>
            Map seven land-cover classes from your satellite images. Measure a
            study area, compare two dates and share the findings in a PDF.
          </p>
          <div className="actions">
            <Link className="button" href="/dashboard">
              Analyze an image <ArrowUpRight size={18} />
            </Link>
            <Link className="button secondary" href="/map">
              Explore map
            </Link>
          </div>
        </div>
        <InteractiveSample />
      </section>
      <section className="workflow-section" aria-labelledby="workflow-title">
        <h2 id="workflow-title">Explore the workspace</h2>
        <div className="grid workflow-grid">
          {workflows.map((workflow) => (
            <Link
              className="card workflow-card"
              key={workflow.href}
              href={workflow.href}
            >
              <span className="workflow-icon" aria-hidden="true">
                <workflow.icon size={20} />
              </span>
              <h3>{workflow.title}</h3>
              <p>{workflow.description}</p>
              <span className="workflow-arrow" aria-hidden="true">
                ↗
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
