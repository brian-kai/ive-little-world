// @ts-check
/* ==========================================================================
   ATELIER IVE — Motion entry point (loaded as <script type="module">)
   --------------------------------------------------------------------------
   Boots every Anime.js motion module after the page's own classic scripts
   have rendered their markup (DOMContentLoaded). Module order matters only
   for the first frame: guardrails first, then the hero entrance.
   ========================================================================== */

import { bootMotion } from "./core.js";
import guards from "./guards.js";
import hero from "./hero.js";
import cards from "./cards.js";
import scroll from "./scroll.js";
import overlays from "./overlays.js";

bootMotion([guards, hero, cards, scroll, overlays]);
