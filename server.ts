import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { approval } from "./roam/contract.ts";

export default defineFacet((_host, self) => {
  serveRequestTypes(self, [approval]);
});
