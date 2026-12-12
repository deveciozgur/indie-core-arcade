import { installFrameCap } from './frameCap';

// Yan etkili modül: main.tsx'in İLK import'u olmalı. framer-motion gibi kütüphaneler requestAnimationFrame'i
// modül yüklenirken yakalar; sınır onlardan önce kurulmazsa o döngüler ekran hızında (165 Hz) çalışmaya devam eder.
installFrameCap();
