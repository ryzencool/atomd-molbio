/** @jsxImportSource nsh */
// The blocks MolBio draws in notes, in atomd's own engine.
import { components } from "./atomd/components";
import { PlasmidMap } from "./src/plasmid-map";
import { SequenceView } from "./src/sequence-view";
import { AlignmentView } from "./src/alignment-view";
import { TraceView } from "./src/trace-view";
import { PlateView } from "./src/plate-view";
import { StructureView } from "./src/structure-view";
import { loadCustomTables } from "./src/custom-load";

// The lab's own enzymes and colours, for the blocks a note draws. Each
// canvas reads `customRev`, so what arrives here reaches the drawing.
void loadCustomTables();

export default components({ components: { PlasmidMap, SequenceView, AlignmentView, TraceView, PlateView, StructureView } });
