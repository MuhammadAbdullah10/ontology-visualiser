/* Headless checks for enumeration values in the viewer.
 *
 *   python -m ontovis.cli examples/research_catalogue_dcam.ttl -o /tmp/dcam.html
 *   node tests/js/test_enum_runtime.js /tmp/dcam.html
 *
 * Same harness as test_viewer_runtime.js: vis-network is replaced by the stub,
 * so these checks are about the viewer's own logic.
 */
const fs = require("fs");
const path = require("path");
const {JSDOM} = require("jsdom");

const htmlPath = process.argv[2];
if (!htmlPath) {
  console.error("usage: node test_enum_runtime.js <exported.html>");
  process.exit(2);
}

let failures = 0;
function check(name, condition, extra) {
  if (condition) {
    console.log("  ok   " + name);
  } else {
    failures++;
    console.log("  FAIL " + name + (extra ? "  → " + extra : ""));
  }
}

const stub = fs.readFileSync(path.join(__dirname, "vis-network-stub.js"), "utf8");
let html = fs.readFileSync(htmlPath, "utf8");
html = html.replace("<script>\n/* ====", "<script>" + stub + "</script>\n<script>\n/* ====");
html = html.replace("loadVis(0);", "start();");

const dom = new JSDOM(html, {runScripts: "dangerously", pretendToBeVisual: true});
const {window} = dom;
const doc = window.document;

setTimeout(() => {
  const payload = window.__ONTOLOGY_PAYLOAD__;
  const {network, nodes, edges} = window.ontovis;
  const byLabel = (label) => payload.classes.find((c) => c.label === label);
  const status = byLabel("Publication Status");
  const access = byLabel("Access Level");
  const publication = byLabel("Publication");
  const baseNodes = payload.classes.length;
  const baseEdges = payload.relations.length;
  const enumNodes = () => nodes.get().filter((n) => n.group === "enum");

  console.log("\nStart-up");
  check("no enumeration nodes before a class is opened", enumNodes().length === 0);
  check("statistics list enumeration values",
        doc.getElementById("stats").textContent.includes("Enumeration values"));

  console.log("\nOpen / close an enumeration");
  network.emit("click", {nodes: [status.id], edges: []});
  check("first click shows every value", enumNodes().length === 5, `${enumNodes().length}`);
  check("values are ovals", enumNodes().every((n) => n.shape === "ellipse"));
  check("values carry their owner", enumNodes().every((n) => n.owner === status.id));
  check("each value has a link to its class",
        edges.get().filter((e) => e.group === "enum" && e.from === status.id).length === 5);
  const details = doc.getElementById("details").textContent;
  check("selection panel lists the values",
        details.includes("Enumeration values") && details.includes("Retracted"));
  check("toggle button names the values", details.includes("Close values"));

  network.emit("click", {nodes: [status.id], edges: []});
  check("second click hides them again", enumNodes().length === 0);
  check("node count restored", nodes.length === baseNodes, `${nodes.length}`);
  check("edge count restored", edges.length === baseEdges, `${edges.length}`);

  let stable = true;
  for (let i = 0; i < 10; i++) {
    network.emit("click", {nodes: [status.id], edges: []});
    network.emit("click", {nodes: [status.id], edges: []});
    if (nodes.length !== baseNodes || edges.length !== baseEdges) stable = false;
  }
  check("toggling ten more times leaves no residue", stable);

  console.log("\nowl:oneOf keeps its order");
  network.emit("click", {nodes: [access.id], edges: []});
  const order = enumNodes().map((n) => n.label);
  check("values appear in list order",
        JSON.stringify(order) === JSON.stringify(["Open", "Embargoed", "Restricted", "Closed"]),
        JSON.stringify(order));
  const firstValue = enumNodes()[0].id;
  network.emit("click", {nodes: [firstValue], edges: []});
  check("clicking a value selects it",
        doc.getElementById("details").textContent.includes("owl:oneOf"));
  check("clicking a value keeps its class open", enumNodes().length === 4);
  network.emit("click", {nodes: [access.id], edges: []});
  check("closing the class removes the selected value", enumNodes().length === 0);

  console.log("\nClasses with attributes are unaffected");
  network.emit("click", {nodes: [publication.id], edges: []});
  check("attributes still open", nodes.get().some((n) => n.group === "attribute"));
  check("no stray values on a non-enumeration class", enumNodes().length === 0);
  network.emit("click", {nodes: [publication.id], edges: []});
  check("and close", nodes.length === baseNodes);

  console.log("\nSearch");
  const input = doc.getElementById("search");
  input.value = "retracted";
  input.dispatchEvent(new window.Event("input"));
  setTimeout(() => {
    const results = doc.getElementById("search-results");
    check("enumeration values have their own group",
          results.textContent.includes("Enumeration values"));
    results.querySelector("[data-idx]").click();
    check("revealing a value opens its class",
          enumNodes().length === 5 && window.ontovis.state.expanded.has(status.id));
    check("and selects the value", window.ontovis.state.selection &&
          window.ontovis.state.selection.type === "enum");

    console.log("\nOpen all / close all");
    doc.getElementById("btn-collapse-all").click();
    doc.getElementById("btn-expand-all").click();
    check("open-all includes enumeration values", enumNodes().length === 9, `${enumNodes().length}`);
    doc.getElementById("btn-collapse-all").click();
    check("close-all removes them", nodes.length === baseNodes && edges.length === baseEdges);

    console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
    process.exit(failures ? 1 : 0);
  }, 300);   // the search box is debounced by 110 ms
}, 200);
