/** Official, unmodified App Store and Google Play badges. */

export const STORE_URLS = {
  algebra: {
    appStore: "https://apps.apple.com/us/app/pana-algebra-play/id6838584370",
    play: "https://play.google.com/store/apps/details?id=org.panagreen.algebraplay",
  },
  domino: {
    appStore: "https://apps.apple.com/us/app/pana-domino-royale/id6838623072",
    play: "https://play.google.com/store/apps/details?id=org.panagreen.dominoroyale",
  },
  sports: {
    appStore: "https://apps.apple.com/us/app/pana-sports-connect/id6838974184",
    play: "https://play.google.com/store/apps/details?id=org.panagreen.sportsconnect",
  },
  morpion: {
    appStore: "https://apps.apple.com/us/app/pana-morpion/id6844286438",
    play: "https://play.google.com/store/apps/details?id=org.panagreen.morpion",
  },
  studyhall: {
    appStore: "https://apps.apple.com/us/app/pana-study-hall/id6842316789",
    play: "https://play.google.com/store/apps/details?id=org.panagreen.studyhall",
  },
} as const;

export default function StoreBadges({
  appStoreUrl,
  playUrl,
}: {
  appStoreUrl: string;
  playUrl: string;
}) {
  return (
    <div className="store-badges flex flex-wrap items-center">
      {/* Apple first in the lineup. Clear space = 1/4 of the 40px badge height. */}
      <a
        href={appStoreUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex p-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-400"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/badges/download-on-the-app-store.svg"
          alt="Download on the App Store"
          height={40}
          className="h-10 w-auto"
        />
      </a>
      {/* Official Play PNG already includes clear space; height is tuned so the ink matches the 40px App Store badge. */}
      <a
        href={playUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-400"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/badges/get-it-on-google-play.png"
          alt="Get it on Google Play"
          height={60}
          className="h-[60px] w-auto"
        />
      </a>
    </div>
  );
}
