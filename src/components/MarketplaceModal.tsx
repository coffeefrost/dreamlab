import React, { useMemo, useState } from 'react';
import { X, ShoppingBag, Upload, Download, Star, Search } from 'lucide-react';
import type { MarketplaceWorld } from '../shared/types';

interface MarketplaceModalProps {
  worlds: MarketplaceWorld[];
  ownedIds: Set<string>;
  credits: number;
  loading: boolean;
  onClose: () => void;
  onBuyAndLoad: (world: MarketplaceWorld) => void;
  onLoadOwned: (world: MarketplaceWorld) => void;
  onPublish: (data: {
    title: string;
    description: string;
    category: MarketplaceWorld['category'];
    price: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const CATEGORIES: Array<'All' | MarketplaceWorld['category']> = [
  'All',
  'Engineering',
  'Arena',
  'Racing',
  'Architecture',
  'Custom',
];

export const MarketplaceModal: React.FC<MarketplaceModalProps> = ({
  worlds,
  ownedIds,
  credits,
  loading,
  onClose,
  onBuyAndLoad,
  onLoadOwned,
  onPublish,
}) => {
  const [tab, setTab] = useState<'browse' | 'publish'>('browse');
  const [category, setCategory] = useState<'All' | MarketplaceWorld['category']>('All');
  const [query, setQuery] = useState('');

  // Publish form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pubCategory, setPubCategory] = useState<MarketplaceWorld['category']>('Custom');
  const [price, setPrice] = useState('100');
  const [pubError, setPubError] = useState<string | null>(null);
  const [pubSuccess, setPubSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return worlds.filter((w) => {
      if (category !== 'All' && w.category !== category) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.description.toLowerCase().includes(q) ||
        w.creator.toLowerCase().includes(q)
      );
    });
  }, [worlds, category, query]);

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPubError(null);
    setPubSuccess(null);
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (trimmedTitle.length < 3) {
      setPubError('Title must be at least 3 characters.');
      return;
    }
    if (trimmedDesc.length < 8) {
      setPubError('Description must be at least 8 characters.');
      return;
    }
    const numericPrice = Math.max(0, Math.min(2500, Math.round(Number(price) || 0)));
    setSubmitting(true);
    const result = await onPublish({
      title: trimmedTitle,
      description: trimmedDesc,
      category: pubCategory,
      price: numericPrice,
    });
    setSubmitting(false);
    if (result.ok) {
      setPubSuccess('Published to the marketplace.');
      setTitle('');
      setDescription('');
      setPrice('100');
      setTab('browse');
    } else {
      setPubError(result.error || 'Could not publish world.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="World Marketplace"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65"
    >
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-[#16191F] border border-white/12 rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-4 min-w-0">
            <h2 className="font-display text-lg font-semibold text-white whitespace-nowrap shrink-0">
              World Marketplace
            </h2>
            <div className="flex items-center gap-1 p-0.5 bg-[#0F1116] rounded-lg">
              <button
                type="button"
                onClick={() => setTab('browse')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'browse' ? 'bg-[#262B35] text-white' : 'text-[#9BA3B2] hover:text-white'
                }`}
              >
                Browse
              </button>
              <button
                type="button"
                onClick={() => setTab('publish')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'publish' ? 'bg-[#262B35] text-white' : 'text-[#9BA3B2] hover:text-white'
                }`}
              >
                Sell Current World
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs text-[#E5E9F0] tabular-nums whitespace-nowrap">
              Balance: <strong className="text-[#F59E0B]">{credits} Cr</strong>
            </span>
            <button
              type="button"
              aria-label="Close marketplace"
              onClick={onClose}
              className="p-2 text-[#9BA3B2] hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        {tab === 'browse' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-white/8 bg-[#12151B]">
              <div className="flex items-center gap-1 overflow-x-auto">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      category === c
                        ? 'bg-[#F59E0B] text-[#111317]'
                        : 'text-[#9BA3B2] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#9BA3B2] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search worlds"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search worlds..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#1C2029] text-white border border-white/10 rounded-lg focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            </div>

            {pubSuccess && (
              <div className="px-6 py-2 text-xs text-[#34D399] bg-[#064E3B]/40 border-b border-[#065F46]">
                {pubSuccess}
              </div>
            )}

            <div className="flex-1 overflow-y-auto forge-scroll p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              {loading ? (
                <div className="col-span-full py-12 text-center text-sm text-[#9BA3B2]">
                  Loading marketplace worlds...
                </div>
              ) : filtered.length === 0 ? (
                <div className="col-span-full py-12 text-center text-sm text-[#9BA3B2]">
                  No worlds match your search.
                </div>
              ) : (
                filtered.map((world) => {
                  const owned = world.owned || ownedIds.has(world.id) || world.price === 0;
                  const canAfford = credits >= world.price;
                  return (
                    <div
                      key={world.id}
                      className="flex flex-col justify-between p-4 bg-[#1D212A] border border-white/8 rounded-lg hover:border-white/20 transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-base font-semibold text-white">
                            {world.title}
                          </h3>
                          <span className="text-xs font-semibold tabular-nums whitespace-nowrap text-[#F59E0B]">
                            {world.price === 0 ? 'Free' : `${world.price} Cr`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-[#9BA3B2] mt-1">
                          <span>{world.creator}</span>
                          <span aria-hidden="true">·</span>
                          <span>{world.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{world.entities.length} objects</span>
                        </div>
                        <p className="text-xs text-[#CBD2DE] mt-2.5 leading-relaxed">
                          {world.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/8">
                        <div className="flex items-center gap-3 text-xs text-[#9BA3B2] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 text-[#F59E0B]" />
                            {world.rating.toFixed(1)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Download className="w-3.5 h-3.5" />
                            {world.downloads}
                          </span>
                        </div>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => onLoadOwned(world)}
                            className="px-4 py-1.5 text-xs font-semibold bg-[#2B313E] hover:bg-[#3A4252] text-white rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Load World
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onBuyAndLoad(world)}
                            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                              canAfford
                                ? 'bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] cursor-pointer'
                                : 'bg-[#2B313E] text-[#64748B] cursor-not-allowed'
                            }`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            Buy &amp; Load
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handlePublishSubmit} className="p-6 space-y-4 overflow-y-auto forge-scroll">
            <p className="text-sm text-[#CBD2DE]">
              Package your current scene layout, custom game rules, and attached ForgeScripts to share or sell on the AetherForge Marketplace.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#CBD2DE]">World Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Orbital Mech Foundry"
                  maxLength={64}
                  className="w-full px-3 py-2 text-sm bg-[#101318] text-white border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B]"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DE]">Category</span>
                  <select
                    value={pubCategory}
                    onChange={(e) => setPubCategory(e.target.value as MarketplaceWorld['category'])}
                    className="w-full px-3 py-2 text-sm bg-[#101318] text-white border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B]"
                  >
                    <option value="Custom">Custom</option>
                    <option value="Engineering">Engineering</option>
                    <option value="Arena">Arena</option>
                    <option value="Racing">Racing</option>
                    <option value="Architecture">Architecture</option>
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#CBD2DE]">Price (Cr)</span>
                  <input
                    type="number"
                    min={0}
                    max={2500}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#101318] text-white border border-white/12 rounded-lg tabular-nums focus:outline-none focus:border-[#F59E0B]"
                  />
                </label>
              </div>
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#CBD2DE]">Description</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what players can drive, operate, script, or battle in this world..."
                maxLength={260}
                className="w-full px-3 py-2 text-sm bg-[#101318] text-white border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B]"
              />
            </label>
            {pubError && (
              <div className="text-xs text-[#FCA5A5] bg-[#450A0A]/50 border border-[#991B1B] px-3 py-2 rounded-lg">
                {pubError}
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setTab('browse')}
                className="px-4 py-2 text-xs font-medium text-[#CBD2DE] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {submitting ? 'Publishing...' : 'Publish World'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
