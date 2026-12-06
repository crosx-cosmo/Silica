'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Plus,
  Clock,
  Smile,
  Hand,
  Heart,
  PartyPopper,
  Leaf,
  Sparkles,
  X,
} from 'lucide-react';

export interface EmojiEntry {
  emoji: string;
  keywords: string;
}

export interface EmojiCategory {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  emojis: EmojiEntry[];
}

export const QUICK_REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🔥', '🎉'];

const RECENT_STORAGE_KEY = 'whisper_recent_emojis_v1';

function parseEmojiCatalog(packed: string): EmojiEntry[] {
  return packed.split('|').map((token) => {
    const [emoji, keywords = ''] = token.split(':');
    return { emoji, keywords };
  });
}

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: Smile,
    emojis: parseEmojiCatalog(
      '😀:grinning happy smile|😃:smile happy joy|😄:laugh happy smile|😁:grin beam teeth|😆:laughing haha xd|😅:sweat relief nervous laugh|🤣:rofl rolling laugh funny|😂:joy tears laugh funny cry|🙂:slightly smiling ok|🙃:upside down silly sarcasm|😉:wink flirt|😊:blush happy warm smile|😇:angel innocent halo|🥰:love hearts adore smiling|😍:heart eyes love crush|🤩:star struck amazed wow|😘:kiss love blow|😗:kissing|😋:yum delicious tasty|😛:tongue playful|😜:wink tongue crazy|🤪:zany goofy wild|😝:squint tongue funny|🤑:money rich cash|🤗:hug warm hands|🤭:oops giggle shy|🤫:shush quiet secret whisper|🤔:thinking hmm wonder|🫡:salute respect yes sir|🤐:zipper mouth secret quiet|🤨:raised eyebrow skeptical|😐:neutral blank meh|😑:expressionless deadpan|😶:no mouth speechless|😏:smirk sly|😒:unamused annoyed|🙄:eye roll whatever|😬:grimace awkward yikes|😮‍💨:exhale sigh relief|😌:relieved peaceful calm|😔:pensive sad sorry|😪:sleepy tired|😴:sleeping zzz nap|😷:mask sick|🤒:fever sick ill|🤕:hurt bandage|🤢:nauseated gross sick|🥵:hot sweating|🥶:cold freezing|🥴:woozy dizzy|😵:dizzy stunned|🤯:mind blown shocked explode|🤠:cowboy howdy|🥳:party celebrate birthday|🥸:disguise incognito|😎:cool sunglasses awesome|🤓:nerd glasses geek|🧐:monocle inspect curious|😕:confused unsure|😟:worried concerned|😮:surprised open mouth wow|😲:astonished shocked|😳:flushed embarrassed|🥺:pleading puppy eyes please|🥹:holding back tears touched|😦:frown surprised|😨:fearful scared|😰:anxious sweat|😥:sad relieved tear|😢:cry sad tear|😭:sob loud cry bawling|😱:scream omg scared|😖:confounded frustrated|😣:persevere struggle|😞:disappointed sad|😤:triumph huff angry|😡:angry mad rage|🤬:cursing furious mad|😈:devil mischievous|💀:skull dead lol|💩:poop funny|🤡:clown silly|👻:ghost spooky boo|👽:alien space|🤖:robot bot ai'
    ),
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: Hand,
    emojis: parseEmojiCatalog(
      '👍:thumbs up yes good like ok|👎:thumbs down no dislike bad|👏:clap applause bravo congrats|🙌:raised hands hooray praise|🫶:heart hands love appreciate|🤝:handshake deal agree|🙏:pray please thanks grateful|👋:wave hello hi bye|👌:ok perfect nice|🤌:chef kiss italian|✌️:peace victory two|🤞:crossed fingers luck hope|🫰:finger heart snap|🤟:love you rock|🤘:rock on metal|🤙:call me shaka chill|👈:point left|👉:point right|👆:point up|👇:point down|☝️:index up one|✋:raised hand stop hi|🤚:back hand|🖐️:high five fingers|🖖:vulcan spock|✊:fist power solidarity|👊:fist bump punch|💪:muscle strong flex gym|🦾:mechanical arm strong|✍️:writing note sign|👀:eyes looking watching see|👁️:eye watch|🧠:brain smart idea think|🫂:hugging people comfort|🧑‍💻:developer coder tech laptop|🤷:shrug idk dunno|🤦:facepalm doh|🙋:raising hand me question|💃:dance woman party|🕺:dance man party'
    ),
  },
  {
    id: 'hearts',
    label: 'Hearts & Symbols',
    icon: Heart,
    emojis: parseEmojiCatalog(
      '❤️:red heart love|🩷:pink heart love|🧡:orange heart|💛:yellow heart|💚:green heart|🩵:light blue heart|💙:blue heart|💜:purple heart whisper|🖤:black heart|🤍:white heart pure|🤎:brown heart|💔:broken heart sad|❤️‍🔥:heart on fire passion|💕:two hearts love|💖:sparkling heart|💗:growing heart|💘:cupid arrow heart|💝:gift ribbon heart|🔥:fire lit hot flame|✨:sparkles magic shine|⭐:star favorite|🌟:glowing star shine|💫:dizzy star sparkle|⚡:lightning fast zap energy|💥:boom explosion bang|💯:100 hundred perfect facts|✅:check mark done yes verified|❌:cross x no wrong|❓:question mark what|❗:exclamation alert important|💬:speech chat message|💭:thought bubble|💤:zzz sleep tired|🎵:music note song|🎶:music notes melody'
    ),
  },
  {
    id: 'celebrate',
    label: 'Celebrate',
    icon: PartyPopper,
    emojis: parseEmojiCatalog(
      '🎉:party popper tada congrats celebrate|🎊:confetti ball celebrate|🎈:balloon birthday|🎁:gift present wrapped|🎂:birthday cake candle|🥂:clinking glasses cheers toast|🍾:champagne celebrate pop|🏆:trophy winner champion|🥇:gold medal first win|🥈:silver medal second|🥉:bronze medal third|👑:crown king queen royal|💎:gem diamond jewel|🎯:bullseye target goal|🎮:video game controller play|🎲:dice luck game|🎬:movie clapper film|🎤:microphone sing karaoke|🎧:headphones music listen|🎸:guitar rock music|🎨:art palette paint create|⚽:soccer football ball|🏀:basketball hoop|🏏:cricket bat ball|🎾:tennis ball|🏅:sports medal award|🎆:fireworks celebrate|🎇:sparkler'
    ),
  },
  {
    id: 'nature',
    label: 'Food & Nature',
    icon: Leaf,
    emojis: parseEmojiCatalog(
      '☕:coffee tea hot morning|🍵:matcha green tea|🧋:boba bubble tea|🍕:pizza food slice|🍔:burger hamburger|🍟:fries chips|🌮:taco mexican|🍜:ramen noodles soup|🍣:sushi japanese|🍩:donut sweet dessert|🍪:cookie snack|🍫:chocolate sweet|🍰:cake slice dessert|🍦:ice cream cone|🍓:strawberry fruit|🍉:watermelon fruit summer|🥭:mango fruit|🥑:avocado food|🌸:cherry blossom flower pink|🌹:rose flower love|🌻:sunflower bright|🌿:herb leaf plant|🍀:four leaf clover luck|🌈:rainbow colors pride|☀️:sun sunny bright|🌙:moon night crescent|⛈️:storm thunder rain|❄️:snowflake winter cold|🌊:ocean wave water|🐶:dog puppy cute|🐱:cat kitty meow|🦊:fox animal|🐼:panda cute bear|🦁:lion king brave|🦄:unicorn magic|🦋:butterfly nature'
    ),
  },
  {
    id: 'objects',
    label: 'Objects & Tech',
    icon: Sparkles,
    emojis: parseEmojiCatalog(
      '🚀:rocket launch ship fast|✈️:airplane travel flight|🚗:car drive|🏠:house home|🔒:lock private secure encrypted|🔓:unlock open|🔑:key access secret|🛡️:shield security protect|📱:phone mobile smartphone|💻:laptop computer work code|📷:camera photo picture|🎥:video camera film|📎:paperclip attach file|📁:folder file|📝:memo note write|📅:calendar date schedule|⏰:alarm clock time|💡:light bulb idea bright|🔔:bell notification alert|📌:pin pushpin save|🔍:search magnifying glass|💰:money bag cash|💸:money wings spend|📦:package box delivery|🌍:earth globe world|🧭:compass explore|🏁:checkered flag finish|🏳️‍🌈:rainbow flag pride|🇮🇳:india flag|🇺🇸:usa america flag'
    ),
  },
];

const ALL_EMOJIS: EmojiEntry[] = EMOJI_CATEGORIES.flatMap((c) => c.emojis);

function readRecentEmojis(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 16)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentEmoji(emoji: string): void {
  if (typeof window === 'undefined' || !emoji) return;
  try {
    const current = readRecentEmojis().filter((e) => e !== emoji);
    window.localStorage.setItem(
      RECENT_STORAGE_KEY,
      JSON.stringify([emoji, ...current].slice(0, 16))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isDirectEmojiInput(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 32 || /^[a-zA-Z0-9\s]+$/.test(trimmed)) return false;
  return /\p{Extended_Pictographic}/u.test(trimmed);
}

interface FullEmojiCatalogProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
  activeEmojis?: string[];
  theme?: 'auto' | 'dark';
  className?: string;
}

export function FullEmojiCatalog({
  onSelect,
  onClose,
  activeEmojis = [],
  theme = 'auto',
  className = '',
}: FullEmojiCatalogProps) {
  const [search, setSearch] = React.useState('');
  const [activeCategory, setActiveCategory] = React.useState<string>('smileys');
  const [recentEmojis, setRecentEmojis] = React.useState<string[]>(() => readRecentEmojis());
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const handlePick = (emoji: string) => {
    recordRecentEmoji(emoji);
    setRecentEmojis((prev) => [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 16));
    onSelect(emoji);
  };

  const trimmedQuery = search.trim().toLowerCase();
  const directEmoji = isDirectEmojiInput(search) ? search.trim() : null;

  const filteredEmojis = React.useMemo(() => {
    if (!trimmedQuery) {
      if (activeCategory === 'recent') {
        return recentEmojis.map((emoji) => ({ emoji, keywords: 'recent' }));
      }
      return (
        EMOJI_CATEGORIES.find((cat) => cat.id === activeCategory)?.emojis ||
        EMOJI_CATEGORIES[0].emojis
      );
    }
    return ALL_EMOJIS.filter(
      (entry) =>
        entry.emoji.includes(trimmedQuery) ||
        entry.keywords.toLowerCase().includes(trimmedQuery)
    );
  }, [trimmedQuery, activeCategory, recentEmojis]);

  const isDarkSurface = theme === 'dark';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 6 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      className={`w-[17.875rem] sm:w-[19.25rem] rounded-2xl border shadow-2xl overflow-hidden ${
        isDarkSurface
          ? 'border-white/12 bg-[#1F1D2E] text-white'
          : 'border-[#E6E3F4] bg-white text-[#1D1B2B] dark:border-[#2F2C45] dark:bg-[#1D1B2D] dark:text-white reading:border-[#DECBB0] reading:bg-[#FBF6EC] reading:text-[#3A2814]'
      } ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={`flex items-center gap-2 px-2.5 pt-2.5 pb-2 border-b ${
          isDarkSurface ? 'border-white/8' : 'border-[#F0EEF8] dark:border-white/8'
        }`}
      >
        <div
          className={`relative flex flex-1 items-center rounded-xl px-2.5 ${
            isDarkSurface ? 'bg-white/8' : 'bg-[#F5F4FA] dark:bg-[#27243A]'
          }`}
        >
          <Search className="h-3.5 w-3.5 text-[#9B96B2] shrink-0" />
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && directEmoji) {
                e.preventDefault();
                handlePick(directEmoji);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose?.();
              }
            }}
            placeholder="Search or paste any emoji..."
            className="h-8 w-full bg-transparent pl-2 pr-1 text-xs focus:outline-none placeholder:text-[#9B96B2]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-[#9B96B2] hover:text-current p-0.5"
              aria-label="Clear emoji search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
              isDarkSurface
                ? 'text-[#ABA6C4] hover:bg-white/10 hover:text-white'
                : 'text-[#8C87A6] hover:bg-[#F3F0FF] hover:text-[#1D1B2B] dark:hover:bg-white/10 dark:hover:text-white'
            }`}
            aria-label="Close emoji picker"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!trimmedQuery && (
        <div
          className={`flex items-center justify-between px-2 py-1.5 border-b ${
            isDarkSurface ? 'border-white/8' : 'border-[#F0EEF8] dark:border-white/8'
          }`}
        >
          {recentEmojis.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveCategory('recent')}
              title="Recently used"
              aria-label="Recently used emojis"
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                activeCategory === 'recent'
                  ? 'bg-[#D9F99D] text-[#1A2E05]'
                  : isDarkSurface
                  ? 'text-[#ABA6C4] hover:bg-white/10 hover:text-white'
                  : 'text-[#8C87A6] hover:bg-[#F3F0FF] dark:hover:bg-white/10'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
            </button>
          )}
          {EMOJI_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                title={cat.label}
                aria-label={cat.label}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                  isSelected
                    ? isDarkSurface
                      ? 'bg-[#D9F99D] text-[#1A2E05]'
                      : 'bg-[#F1EEFF] text-[#4E3EC8] dark:bg-[#322B5C] dark:text-[#D9F99D]'
                    : isDarkSurface
                    ? 'text-[#ABA6C4] hover:bg-white/10 hover:text-white'
                    : 'text-[#8C87A6] hover:bg-[#F3F0FF] dark:hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
        </div>
      )}

      {directEmoji && (
        <div className="px-2.5 pt-2">
          <button
            type="button"
            onClick={() => handlePick(directEmoji)}
            className="flex w-full items-center justify-between rounded-xl bg-[#D9F99D]/20 border border-[#D9F99D]/40 px-3 py-1.5 text-xs font-medium hover:bg-[#D9F99D]/30 transition-colors"
          >
            <span>Use custom emoji</span>
            <span className="text-base">{directEmoji}</span>
          </button>
        </div>
      )}

      <div className="h-[12.25rem] overflow-y-auto p-2">
        {filteredEmojis.length > 0 ? (
          <div className="grid grid-cols-8 gap-0.5">
            {filteredEmojis.map((entry, idx) => {
              const isReacted = activeEmojis.includes(entry.emoji);
              return (
                <button
                  key={`${entry.emoji}-${idx}`}
                  type="button"
                  onClick={() => handlePick(entry.emoji)}
                  title={entry.keywords}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg text-[1.0625rem] transition-transform hover:scale-120 active:scale-95 ${
                    isReacted
                      ? 'bg-[#D9F99D]/30 ring-1 ring-[#8B78F5]'
                      : isDarkSurface
                      ? 'hover:bg-white/12'
                      : 'hover:bg-[#F3F0FF] dark:hover:bg-white/10'
                  }`}
                >
                  {entry.emoji}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-center px-4 text-[#8D89A3]">
            <p className="text-xs font-medium">No matching emojis</p>
            <p className="mt-1 text-[0.6875rem] opacity-80">
              Try &quot;heart&quot;, &quot;laugh&quot;, &quot;fire&quot;, or paste any emoji from your keyboard
            </p>
          </div>
        )}
      </div>
    </motion.div>
  );
}

interface QuickReactionPickerProps {
  open: boolean;
  align: 'left' | 'right';
  activeEmojis?: string[];
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function QuickReactionPicker({
  open,
  align,
  activeEmojis = [],
  onSelect,
  onClose,
}: QuickReactionPickerProps) {
  const [expanded, setExpanded] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  const handleSelectEmoji = (emoji: string) => {
    recordRecentEmoji(emoji);
    setExpanded(false);
    onSelect(emoji);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          ref={containerRef}
          className={`absolute bottom-full mb-2 z-40 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {expanded ? (
            <FullEmojiCatalog
              onSelect={handleSelectEmoji}
              onClose={() => {
                setExpanded(false);
                onClose();
              }}
              activeEmojis={activeEmojis}
            />
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 4 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="flex items-center gap-0.5 rounded-2xl border border-[#E6E3F4] bg-white/95 backdrop-blur-md p-1 shadow-xl dark:border-[#2F2C45] dark:bg-[#1D1B2D]/95 reading:border-[#DECBB0] reading:bg-[#FBF6EC]/95"
            >
              {QUICK_REACTION_EMOJIS.map((emoji) => {
                const isSelected = activeEmojis.includes(emoji);
                return (
                  <motion.button
                    key={emoji}
                    type="button"
                    whileHover={{ scale: 1.28, y: -2 }}
                    whileTap={{ scale: 0.84 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                    onClick={() => handleSelectEmoji(emoji)}
                    className={`flex h-8 w-8 items-center justify-center rounded-xl text-[1rem] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F1EEFF] ring-1 ring-[#8B78F5] dark:bg-[#322B5C]'
                        : 'hover:bg-[#F3F0FF] dark:hover:bg-[#2C2845]'
                    }`}
                    title={`React with ${emoji}`}
                    aria-label={`React with ${emoji}`}
                  >
                    {emoji}
                  </motion.button>
                );
              })}

              <div className="mx-0.5 h-5 w-px bg-[#ECEAF7] dark:bg-white/10" />

              <motion.button
                type="button"
                whileHover={{ scale: 1.12, rotate: 90 }}
                whileTap={{ scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                onClick={() => setExpanded(true)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F4F2FC] text-[#5B4CE6] hover:bg-[#EAE5FF] dark:bg-[#2A2644] dark:text-[#D9F99D] dark:hover:bg-[#353057] transition-colors cursor-pointer"
                title="Browse all emojis"
                aria-label="Browse all emojis"
              >
                <Plus className="h-4 w-4" />
              </motion.button>
            </motion.div>
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
