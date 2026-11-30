import { useEffect, useSyncExternalStore } from 'react';
import { DEFAULT_STAGES } from '../lib/defaults';
import type { StageConfig } from '../lib/types';
import { getPrizeSnapshots, readSnapshots, subscribeSnapshots } from '../three/prizes';

/**
 * Ödül ikonu önceliği: yüklenen görsel > (varsayılan emoji değiştirilmediyse) 3D model render'ı > admin'in girdiği emoji.
 */
export function PrizeIcon({ stage, index, size = 48 }: { stage: StageConfig; index?: number; size?: number }) {
  const shots = useSyncExternalStore(subscribeSnapshots, readSnapshots);
  const useModel = index !== undefined && DEFAULT_STAGES[index] && stage.icon === DEFAULT_STAGES[index].icon && !stage.image;
  useEffect(() => {
    if (useModel && !shots) void getPrizeSnapshots();
  }, [useModel, shots]);

  if (stage.image) {
    return <img src={stage.image} alt="" draggable={false} style={{ width: size, height: size }} className="object-contain shrink-0" />;
  }
  if (useModel) {
    return shots ? (
      <img src={shots[index!]} alt="" draggable={false} style={{ width: size, height: size, filter: 'drop-shadow(0 6px 6px rgba(30,27,75,.25))' }} className="object-contain shrink-0" />
    ) : (
      <span style={{ width: size, height: size }} className="inline-block shrink-0 rounded-full bg-[#eef1fb]" />
    );
  }
  return (
    <span style={{ fontSize: size * 0.78, lineHeight: 1, width: size, height: size }} className="inline-flex items-center justify-center shrink-0">
      {stage.icon}
    </span>
  );
}
