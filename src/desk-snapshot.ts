import type { DeskObject } from './model';

// Only the model owns stored cards. An asset lives as long as a current or
// historical card refers to it. The view's disposable Blob URLs stay separate.
type ImageAsset = Readonly<{ src: string }>;
export type StoredCard = {
  readonly data: Omit<DeskObject, 'src'>;
  readonly asset?: ImageAsset;
};
export type Snapshot = readonly StoredCard[];
export type CardOrigin = { card: StoredCard; view: DeskObject };

/** Take ownership of a validated scene. Only a surviving card can reuse its own asset. */
export function storeSnapshot(scene: DeskObject[], previous?: ReadonlyMap<string, CardOrigin>): Snapshot {
  return scene.map(object => {
    const origin = previous?.get(object.id);
    // Keyboard geometry commits preserve the identity of unchanged validated cards.
    if (origin?.view === object) return origin.card;
    if (object.src === undefined) return { data: object };
    const { src, ...data } = object;
    const prior = origin?.card.asset;
    return { data, asset: prior?.src === src ? prior : Object.freeze({ src }) };
  });
}

/** Internal read only. Mutable callers must use copySnapshot. */
export function cardView(card: StoredCard): DeskObject {
  return card.asset ? { ...card.data, src: card.asset.src } : card.data;
}

/** Copy mutable properties together, keeping large image strings out of structuredClone. */
export function copySnapshot(cards: Snapshot): DeskObject[] {
  const result: DeskObject[] = structuredClone(cards.map(card => card.data));
  cards.forEach(({ asset }, index) => {
    if (asset) result[index].src = asset.src;
  });
  return result;
}
