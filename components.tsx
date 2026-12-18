/** @jsxImportSource nsh */
// The blocks MolBio draws in notes, in atomd's own engine.
import { components } from "./atomd/components";
import { PlasmidMap } from "./src/plasmid-map";
import { SequenceView } from "./src/sequence-view";
import { AlignmentView } from "./src/alignment-view";
import { TraceView } from "./src/trace-view";
import { PlateView } from "./src/plate-view";

export default components({ components: { PlasmidMap, SequenceView, AlignmentView, TraceView, PlateView } });
