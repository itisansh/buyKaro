import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { MOTION } from "./motionTokens.js";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
} else {
  gsap.registerPlugin(useGSAP);
}

export { gsap, ScrollTrigger, useGSAP, MOTION };
