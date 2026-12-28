import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { MOTION } from "./motionTokens.js";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);
} else {
  gsap.registerPlugin(useGSAP);
}

export { gsap, ScrollTrigger, SplitText, useGSAP, MOTION };
