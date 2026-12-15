import type { Metadata } from "next";
import Link from "next/link";
import PageIntro from "@/components/PageIntro";
import StoreBadges, { STORE_URLS } from "@/components/StoreBadges";

export const metadata: Metadata = {
  title: "Apps",
  description:
    "Download PANA Algebra Play, PANA Domino Royale, PANA Sports Connect, PANA Morpion, and PANA Study Hall on the App Store and Google Play.",
};

const APPS = [
  {
    name: "PANA Algebra Play",
    pitch:
      "A free math adventure from the basics to Linear Algebra. 41 worlds, short levels, works offline, no ads and no account. English, Spanish, and French.",
    web: "https://algebra.panagreen.org",
    ...STORE_URLS.algebra,
    note: null as string | null,
  },
  {
    name: "PANA Domino Royale",
    pitch:
      "Classic Caribbean dominoes: Partners, Cut Throat, and Muggins. Practice with bots offline, or share a 4-letter room code with friends. No ads, no accounts, and no real-money gambling — just the game. English, Kreyòl, Español, and Français.",
    web: "https://play.panagreen.org",
    ...STORE_URLS.domino,
    note: null,
  },
  {
    name: "PANA Sports Connect",
    pitch:
      "Find or post a free pickup game near you. Soccer, basketball, volleyball, pickleball, and more. No account and no ads. Started on Florida’s Treasure Coast and Palm Beach County, and open worldwide.",
    web: "https://sports.panagreen.org",
    ...STORE_URLS.sports,
    note: "The App Store listing is for adults 18 and older.",
  },
  {
    name: "PANA Morpion",
    pitch:
      "The notebook-paper game: take turns drawing X and O where the lines cross, and be the first to get five in a row. Pass and play with a friend on one device, or play the computer on Easy, Medium, or Hard. Works offline, no ads, and no account.",
    web: "https://morpion.panagreen.org",
    ...STORE_URLS.morpion,
    note: null,
  },
  {
    name: "PANA Study Hall",
    pitch:
      "A free K–12 learning app with 86 lessons across 6 levels and 5 subjects, all built in so it works offline. Short lessons, practice, quizzes, and stars. No ads and no account.",
    web: "https://studyhall.panagreen.org",
    ...STORE_URLS.studyhall,
    note: null,
  },
];

export default function AppsPage() {
  return (
    <main>
      <PageIntro eyebrow="Our apps" title="Free on the App Store and Google Play.">
        <p>
          PANA Green makes free apps with no accounts required. Download them for iPhone, iPad, or
          Android, or play in your browser.
        </p>
      </PageIntro>

      <section className="mx-auto max-w-6xl px-6 py-16">
        {/* Flex-wrap instead of a fixed grid so a row that isn't full (5 cards = 3 + 2) stays centered. */}
        <ul className="flex flex-wrap justify-center gap-6">
          {APPS.map((app) => (
            <li
              key={app.name}
              className="flex w-full flex-col rounded-2xl border border-white/10 bg-white/[0.02] p-6 md:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]"
            >
              <h2 className="mb-3 text-xl font-semibold">{app.name}</h2>
              <p className="mb-4 flex-1 text-sm text-gray-400">{app.pitch}</p>
              {app.note && <p className="mb-4 text-sm text-gray-500">{app.note}</p>}
              <StoreBadges appStoreUrl={app.appStore} playUrl={app.play} />
              <p className="mt-2 px-2.5 text-sm text-gray-500">
                Or{" "}
                <Link href={app.web} className="text-green-400 hover:text-green-300">
                  play on the web
                </Link>
                .
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-12 max-w-3xl text-xs text-gray-500">
          App Store and the Apple logo are trademarks of Apple Inc. Google Play and the Google Play
          logo are trademarks of Google LLC.
        </p>
      </section>
    </main>
  );
}
