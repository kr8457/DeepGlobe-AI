import { classes, colors } from "../../lib/api";
export const dynamic = "force-static";
export default function Docs() {
  return (
    <>
      <h1>Model documentation</h1>
      <p>
        Semantic segmentation assigns one land-cover class to each pixel. The
        backend reconstructs the configured seven-class checkpoint, resizes and
        normalizes RGB input, and uses softmax probabilities.
      </p>
      <div className="grid">
        {classes.map((c, i) => (
          <section className="card" key={c}>
            <span
              style={{
                display: "inline-block",
                background: colors[i],
                width: 20,
                height: 20,
              }}
            />{" "}
            {c}
          </section>
        ))}
      </div>
      <p>
        Evaluation uses grouped test patches, a pixel confusion matrix, macro
        precision/recall/F1 and sampled one-vs-rest ROC. Actual measured values
        are available after login. External checkpoint provenance must be
        verified before claiming independent evaluation.
      </p>
    </>
  );
}
