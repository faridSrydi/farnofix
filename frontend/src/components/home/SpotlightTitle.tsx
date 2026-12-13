import { motion } from 'framer-motion';

/** Judul bergradien yang bergerak perlahan. Muncul dengan efek tracking saat masuk layar. */
export function SpotlightTitle({ text }: { text: string }) {
  return (
    <motion.h2
      initial={{ opacity: 0, y: 24, letterSpacing: '0.3em' }}
      whileInView={{ opacity: 1, y: 0, letterSpacing: '0.02em' }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      className="select-none text-center text-[46px] font-bold leading-none sm:text-6xl"
      style={{
        backgroundImage: 'linear-gradient(90deg, #fb923c, #f472b6, #60a5fa, #2563eb, #fb923c)',
        backgroundSize: '200% auto',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
        animation: 'gradshift 6s linear infinite',
      }}
    >
      {text}
    </motion.h2>
  );
}
