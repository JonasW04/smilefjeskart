import type { Metadata } from "next";
import { notFound } from "next/navigation";
import StederSide, { lesSide, stederSideMetadata, stederSideParams } from "@/components/analyse/StederSide";
import { getOmrade, kommuner } from "@/lib/server/omrader";

type Params = { slug: string; side: string };

// Hele stedslista side for side, for kommuner med flere steder enn områdesiden lister selv. Bygges ved deploy.
export function generateStaticParams(): Params[] {
  return stederSideParams(kommuner());
}
export const dynamicParams = false;

async function hent(params: Promise<Params>) {
  const { slug, side } = await params;
  const o = getOmrade("kommune", slug);
  const n = o ? lesSide(o, side) : null;
  return o && n ? { o, n } : null;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const funnet = await hent(params);
  return funnet ? stederSideMetadata(funnet.o, funnet.n) : { title: "Fant ikke siden – Smilefjeskartet" };
}

export default async function StederSidePage({ params }: { params: Promise<Params> }) {
  const funnet = await hent(params);
  if (!funnet) notFound();
  return <StederSide o={funnet.o} side={funnet.n} />;
}
