import React from 'react';
import { Camera } from 'lucide-react';

interface FieldGuideViewProps {
  onStartScan: () => void;
}

const HUNTING_TIPS = [
  {
    index: '01.',
    title: 'Spot hidden faces in pairs',
    body: 'Electrical outlets, dual sinks, car headlights, rivets, and cabinet knobs create natural eye pairs. Any curved seam, latch, or shadow underneath finishes the expression.',
  },
  {
    index: '02.',
    title: 'Watch clouds, bark & puddles for animals',
    body: 'Drifting clouds, weathered tree knots, rock outcrops, and spilled liquid frequently form silhouettes of dragons, owls, dogs, fish, guitars, or sailboats.',
  },
  {
    index: '03.',
    title: 'Explore options & bring them to life',
    body: 'Eye Spy traces real contours and lines to uncover multiple possibilities per photo and turns each pick into an illustration—or type what you spot in "What do you see?" to create your own.',
  },
];

export const FieldGuideView: React.FC<FieldGuideViewProps> = ({ onStartScan }) => {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-zinc-500 mb-2">Field Guide</p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#141416] sm:text-4xl text-balance">
          Why our brains see faces, animals &amp; shapes everywhere.
        </h1>
        <p className="mt-4 text-base text-zinc-600 leading-relaxed">
          Pareidolia is the human tendency to recognize familiar faces, creatures, and everyday
          objects in random textures and silhouettes. Whether it is a surprised coffee mug, a
          cloud dragon, or a rock shaped like a whale, Eye Spy finds and outlines the illusion.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
        {HUNTING_TIPS.map((tip) => (
          <div key={tip.index} className="rounded-2xl border border-zinc-200 bg-white p-6">
            <h2 className="font-display text-lg font-semibold text-[#141416]">
              {tip.index} {tip.title}
            </h2>
            <p className="mt-3 text-sm text-zinc-600 leading-relaxed">{tip.body}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#141416]">
            Ready to spot your next discovery?
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            Point your camera at clouds, tree bark, puddles, food, or building facades.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartScan}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#141416] px-6 py-3 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <Camera className="h-4 w-4" />
          Open Camera
        </button>
      </div>
    </section>
  );
};
