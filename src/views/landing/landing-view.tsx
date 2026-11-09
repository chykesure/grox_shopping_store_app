// Grox Shopping Store  public marketing landing page
// Premium glassmorphic design with green → orange brand gradients
// World-class, mobile-first, animated with framer-motion
'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
  motion,
  useScroll,
  useTransform,
  type Variants,
} from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Store,
  ShoppingBag,
  ShoppingCart,
  Truck,
  ShieldCheck,
  ArrowRight,
  ArrowUpRight,
  MapPin,
  Phone,
  Mail,
  Facebook,
  Instagram,
  MessageCircle,
  Music2,
  Sparkles,
  Package,
  CreditCard,
  Clock,
  Star,
  ChevronRight,
  Apple,
  Milk,
  Droplet,
  Beef,
  Baby,
  Coffee,
  Cookie,
  Sprout,
  CheckCircle2,
  BadgeCheck,
  PackageCheck,
  Wallet,
  Heart,
  Menu,
  X,
  Quote,
  Timer,
  Home,
  User,
} from 'lucide-react'
import { APP_NAME } from '@/lib/constants'

/* ============================================================
   Mobile Bottom Navigation  native app feel on phones
   ============================================================ */
import { usePathname } from 'next/navigation'

const MOBILE_TABS = [
  { id: 'home', label: 'Home', icon: Home, href: '/' },
  { id: 'shop', label: 'Shop', icon: ShoppingBag, href: '/shop' },
  { id: 'cart', label: 'Cart', icon: ShoppingCart, href: '/shop/checkout' },
  { id: 'track', label: 'Track', icon: Package, href: '/shop/track' },
  { id: 'account', label: 'Account', icon: User, href: '/login' },
]

function MobileBottomNav() {
  const router = useRouter()
  const pathname = usePathname()

  const activeTab = (() => {
    if (pathname === '/') return 'home'
    if (pathname.startsWith('/shop/checkout')) return 'cart'
    if (pathname.startsWith('/shop/track')) return 'track'
    if (pathname.startsWith('/shop')) return 'shop'
    if (pathname.startsWith('/login')) return 'account'
    return ''
  })()

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 glass-strong border-t border-border/40">
      <div className="flex items-center justify-around h-14 px-2">
        {MOBILE_TABS.map(tab => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => router.push(tab.href)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${isActive ? 'text-primary' : 'text-muted-foreground'
                }`}
            >
              <div className={`relative ${isActive ? 'scale-110' : ''} transition-transform`}>
                <Icon className="h-5 w-5" />
                {isActive && (
                  <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-primary" />
                )}
              </div>
              <span className="text-[9px] font-medium">{tab.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/* ============================================================
   Static content  store info, socials, features, categories
   ============================================================ */

const STORE_INFO = {
  name: 'Grox Shopping Store',
  tagline: 'Shop smarter. Live better.',
  description:
    'Your trusted neighbourhood supermarket in Ilesha  now online. Fresh groceries, quality products, and lightning-fast delivery, all in a few taps.',
  address: 'B338 Imo-Akure Road, Ilesha, Osun State',
  phone: '+234 707 624 0239',
  phoneHref: 'tel:+2347076240239',
  email: 'info@groxstore.com',
  emailHref: 'mailto:info@groxstore.com',
  hours: 'Mon – Sat: 8:00 AM – 9:00 PM • Sun: 10:00 AM – 6:00 PM',
  mapsEmbed:
    'https://maps.google.com/maps?q=B338%20Imo-Akure%20Road%2C%20Ilesha%2C%20Osun%20State%2C%20Nigeria&t=&z=14&ie=UTF8&iwloc=&output=embed',
  mapsLink: 'https://www.google.com/maps/search/?api=1&query=Ilesha+Osun+State+Nigeria',
}

const SOCIAL_LINKS = [
  {
    name: 'WhatsApp',
    href: 'https://wa.me/2347076240239',
    icon: MessageCircle,
    hover: 'group-hover:bg-[oklch(0.62_0.17_150)] group-hover:text-white group-hover:border-transparent',
    label: 'Chat with us',
  },
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/groxshoppingstore',
    icon: Instagram,
    hover: 'group-hover:bg-[oklch(0.62_0.2_15)] group-hover:text-white group-hover:border-transparent',
    label: 'Follow us',
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@groxshoppingstore',
    icon: Music2,
    hover: 'group-hover:bg-foreground group-hover:text-background group-hover:border-transparent',
    label: 'Watch us',
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/share/18eH1ZyZNH/',
    icon: Facebook,
    hover: 'group-hover:bg-[oklch(0.55_0.18_255)] group-hover:text-white group-hover:border-transparent',
    label: 'Like our page',
  },
]

const FEATURES = [
  {
    icon: ShoppingBag,
    title: 'Online Ordering',
    desc: 'Browse thousands of products from the comfort of your home and place an order in seconds  no queues, no waiting.',
    accent: 'from-[oklch(0.52_0.16_152)] to-[oklch(0.62_0.16_130)]',
  },
  {
    icon: Truck,
    title: 'Fast Delivery',
    desc: 'Same-day delivery across Ilesha and neighbouring towns. Your groceries arrive fresh, fast, and reliably.',
    accent: 'from-[oklch(0.62_0.16_130)] to-[oklch(0.72_0.17_75)]',
  },
  {
    icon: ShieldCheck,
    title: 'Quality Products',
    desc: 'Every item is hand-picked and quality-checked. Fresh produce, authentic brands, and genuine goods  every single time.',
    accent: 'from-[oklch(0.72_0.17_75)] to-[oklch(0.68_0.19_50)]',
  },
  {
    icon: CreditCard,
    title: 'Secure Payment',
    desc: 'Pay with card, bank transfer, or cash on delivery. Bank-grade encryption protects every single transaction.',
    accent: 'from-[oklch(0.68_0.19_50)] to-[oklch(0.6_0.2_30)]',
  },
]

const CATEGORIES = [
  { icon: Sprout, name: 'Fresh Produce', tag: 'Fruits & Vegetables', count: '320+ items' },
  { icon: Beef, name: 'Meat & Poultry', tag: 'Fresh & Frozen', count: '85+ items' },
  { icon: Milk, name: 'Dairy & Eggs', tag: 'Milk, Cheese, Yogurt', count: '120+ items' },
  { icon: Coffee, name: 'Beverages', tag: 'Coffee, Tea, Juices', count: '210+ items' },
  { icon: Cookie, name: 'Bakery', tag: 'Bread & Pastries', count: '60+ items' },
  { icon: Package, name: 'Pantry Staples', tag: 'Rice, Beans, Spices', count: '540+ items' },
  { icon: Droplet, name: 'Household', tag: 'Cleaning & Care', count: '180+ items' },
  { icon: Baby, name: 'Baby Care', tag: 'Diapers, Food, Toys', count: '95+ items' },
]

const STATS = [
  { value: '1,600+', label: 'Products available', icon: Package },
  { value: 'Ilesha', label: 'Based in Osun State', icon: MapPin },
  { value: 'Nov 2025', label: 'Serving our community', icon: Clock },
  { value: 'Online', label: 'Order & track delivery', icon: ShoppingBag },
]

const TRUST_ITEMS = [
  { icon: BadgeCheck, label: 'Authentic Brands' },
  { icon: PackageCheck, label: 'Quality Checked' },
  { icon: Wallet, label: 'Multiple Payment Options' },
  { icon: Truck, label: 'Same-Day Delivery' },
  { icon: ShieldCheck, label: 'Secure Checkout' },
  { icon: Clock, label: 'Open 7 Days' },
]

// Testimonials removed  no fake reviews

const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'categories', label: 'Categories' },
  { id: 'about', label: 'About' },
  { id: 'location', label: 'Location' },
  { id: 'contact', label: 'Contact' },
]

/* ============================================================
   Animation variants
   ============================================================ */

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 28 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      delay: i * 0.08,
      ease: [0.22, 1, 0.36, 1],
    },
  }),
}

const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.8, ease: 'easeOut' } },
}

const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.92 },
  visible: (i: number = 0) => ({
    opacity: 1,
    scale: 1,
    transition: { duration: 0.55, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] },
  }),
}

const containerStagger: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
}

/* ============================================================
   Helper: smooth scroll to a section id
   ============================================================ */

function useSmoothScroll() {
  return React.useCallback((id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])
}

/* ============================================================
   Background  gradient orbs + grid pattern (shared)
   ============================================================ */

function BackgroundField() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-premium-radial" />
      <div className="absolute inset-0 bg-grid-pattern opacity-50" />
      {/* Gradient orbs */}
      <div className="absolute -top-32 -left-32 h-[32rem] w-[32rem] rounded-full bg-brand-gradient opacity-20 blur-[140px]" />
      <div className="absolute top-1/4 -right-40 h-[36rem] w-[36rem] rounded-full bg-brand-gradient opacity-15 blur-[150px]" />
      <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-[oklch(0.72_0.17_75)] opacity-20 blur-[120px]" />
    </div>
  )
}

/* ============================================================
   Brand logo mark
   ============================================================ */

function BrandMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <div className="relative">
      <div className={`absolute inset-0 bg-brand-gradient blur-md opacity-50 ${className}`} />
      <div className={`relative ${className} rounded-xl bg-brand-gradient flex items-center justify-center glow-brand-strong`}>
        <Store className="h-1/2 w-1/2 text-white" />
      </div>
    </div>
  )
}

/* ============================================================
   Floating navbar
   ============================================================ */

function Navbar() {
  const router = useRouter()
  const scrollTo = useSmoothScroll()
  const [scrolled, setScrolled] = React.useState(false)
  const [mobileOpen, setMobileOpen] = React.useState(false)

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const goShop = () => router.push('/shop')
  const goLogin = () => router.push('/login')

  return (
    <motion.header
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="fixed top-0 inset-x-0 z-50 px-3 sm:px-4 lg:px-6 pt-3"
    >
      <nav
        className={`mx-auto max-w-7xl rounded-2xl px-3 sm:px-5 transition-all duration-300 ${scrolled ? 'glass-strong shadow-lg' : 'glass'
          }`}
      >
        <div className="flex h-14 sm:h-16 items-center justify-between gap-3">
          {/* Logo */}
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 shrink-0 group"
          >
            <BrandMark className="h-9 w-9 sm:h-10 sm:w-10" />
            <div className="text-left hidden xs:block sm:block">
              <div className="text-sm sm:text-base font-bold tracking-tight leading-none">
                Grox
              </div>
              <div className="text-[10px] sm:text-xs text-muted-foreground leading-none mt-0.5">
                Shopping Store
              </div>
            </div>
          </button>

          {/* Center nav links */}
          <div className="hidden lg:flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                onClick={() => scrollTo(link.id)}
                className="px-3.5 py-2 text-sm font-medium text-muted-foreground hover:text-foreground rounded-lg hover:bg-brand-soft transition-all"
              >
                {link.label}
              </button>
            ))}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            <Button
              onClick={goLogin}
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex h-9 text-sm font-medium"
            >
              Staff Login
            </Button>
            <Button
              onClick={goShop}
              size="sm"
              className="h-9 sm:h-10 bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand font-semibold"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Shop Now</span>
              <span className="sm:hidden">Shop</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-brand-soft transition-colors"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown */}
        <motion.div
          initial={false}
          animate={{ height: mobileOpen ? 'auto' : 0, opacity: mobileOpen ? 1 : 0 }}
          transition={{ duration: 0.25 }}
          className="lg:hidden overflow-hidden"
        >
          <div className="pb-3 pt-1 flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                onClick={() => {
                  scrollTo(link.id)
                  setMobileOpen(false)
                }}
                className="px-3 py-2.5 text-sm font-medium text-left text-muted-foreground hover:text-foreground rounded-lg hover:bg-brand-soft transition-all"
              >
                {link.label}
              </button>
            ))}
            <button
              onClick={goLogin}
              className="px-3 py-2.5 text-sm font-medium text-left text-muted-foreground hover:text-foreground rounded-lg hover:bg-brand-soft transition-all"
            >
              Staff Login
            </button>
          </div>
        </motion.div>
      </nav>
    </motion.header>
  )
}

/* ============================================================
   Hero  headline, CTAs, stats, floating storefront mockup
   ============================================================ */

function Hero() {
  const router = useRouter()
  const heroRef = React.useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  })
  const orbY1 = useTransform(scrollYProgress, [0, 1], [0, 120])
  const orbY2 = useTransform(scrollYProgress, [0, 1], [0, -80])
  const contentY = useTransform(scrollYProgress, [0, 1], [0, 60])
  const contentOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0])

  const goShop = () => router.push('/shop')
  const goLogin = () => router.push('/login')

  return (
    <section
      ref={heroRef}
      className="relative pt-28 sm:pt-32 lg:pt-36 pb-16 sm:pb-20 lg:pb-24 overflow-hidden"
    >
      <BackgroundField />

      {/* Parallax orbs (decorative, above base background) */}
      <motion.div
        style={{ y: orbY1 }}
        className="pointer-events-none absolute top-20 -left-20 h-72 w-72 rounded-full bg-brand-gradient opacity-25 blur-[110px] hidden sm:block"
      />
      <motion.div
        style={{ y: orbY2 }}
        className="pointer-events-none absolute top-40 -right-24 h-80 w-80 rounded-full bg-[oklch(0.72_0.17_75)] opacity-25 blur-[120px] hidden sm:block"
      />

      <motion.div
        style={{ y: contentY, opacity: contentOpacity }}
        className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
      >
        <div className="grid lg:grid-cols-[1.05fr_0.95fr] gap-10 lg:gap-12 items-center">
          {/* LEFT  copy */}
          <div className="text-center lg:text-left">
            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              className="inline-flex items-center gap-2 rounded-full glass px-3.5 py-1.5 text-xs sm:text-sm font-medium text-muted-foreground mb-5"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-75 animate-ping" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
              </span>
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>Nigerian retail, reimagined</span>
            </motion.div>

            <motion.h1
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              custom={1}
              className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-bold tracking-tight leading-[1.05]"
            >
              Your supermarket,
              <br className="hidden sm:block" />{' '}
              <span className="text-brand-gradient">now in your pocket.</span>
            </motion.h1>

            <motion.p
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              custom={2}
              className="mt-5 sm:mt-6 text-base sm:text-lg lg:text-xl text-muted-foreground max-w-xl mx-auto lg:mx-0 leading-relaxed"
            >
              {STORE_INFO.description} From fresh produce to household essentials 
              delivered to your door across Ilesha and beyond.
            </motion.p>

            {/* CTAs */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="visible"
              custom={3}
              className="mt-8 flex flex-col sm:flex-row items-center gap-3 sm:gap-4 justify-center lg:justify-start"
            >
              <Button
                onClick={goShop}
                size="lg"
                className="h-12 sm:h-13 px-7 text-base bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand-strong font-semibold w-full sm:w-auto"
              >
                <ShoppingBag className="h-5 w-5" />
                Shop Now
                <ArrowRight className="h-5 w-5" />
              </Button>
              <Button
                onClick={goLogin}
                size="lg"
                variant="outline"
                className="h-12 sm:h-13 px-6 text-base font-medium glass border-border hover:bg-brand-soft w-full sm:w-auto"
              >
                <ShieldCheck className="h-4 w-4 text-primary" />
                Staff Login
              </Button>
            </motion.div>

            {/* Stats row */}
            <motion.div
              variants={containerStagger}
              initial="hidden"
              animate="visible"
              className="mt-10 sm:mt-12 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-2xl mx-auto lg:mx-0"
            >
              {STATS.map((stat) => (
                <motion.div
                  key={stat.label}
                  variants={fadeUp}
                  className="glass rounded-xl px-3 py-3 sm:px-4 sm:py-4 text-center sm:text-left"
                >
                  <stat.icon className="h-4 w-4 text-primary mb-1.5 mx-auto sm:mx-0" />
                  <div className="text-xl sm:text-2xl font-bold tracking-tight text-brand-gradient">
                    {stat.value}
                  </div>
                  <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 leading-tight">
                    {stat.label}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>

          {/* RIGHT  floating storefront mockup */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative hidden lg:block"
          >
            <StorefrontMockup />
          </motion.div>
        </div>
      </motion.div>

      {/* Trust marquee */}
      <TrustMarquee />
    </section>
  )
}

/* ============================================================
   Hero visual  floating storefront device mockup
   ============================================================ */

function StorefrontMockup() {
  const products = [
    { icon: Apple, name: 'Fresh Apples', weight: '1kg', price: '₦2,500' },
    { icon: Milk, name: 'Whole Milk', weight: '1L', price: '₦1,800' },
    { icon: Beef, name: 'Beef Cuts', weight: '500g', price: '₦4,200' },
    { icon: Cookie, name: 'Bread Loaf', weight: '400g', price: '₦1,200' },
  ]

  return (
    <div className="relative">
      {/* Glow base */}
      <div className="absolute -inset-6 bg-brand-gradient opacity-20 blur-[80px] rounded-[2rem]" />

      {/* Floating accent chips */}
      <motion.div
        animate={{ y: [0, -12, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-6 -left-8 z-20"
      >
        <div className="glass-strong rounded-xl px-3.5 py-2.5 flex items-center gap-2 shadow-lg">
          <div className="rounded-lg bg-brand-gradient p-1.5">
            <Truck className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="text-xs font-semibold leading-none">Free Delivery</div>
            <div className="text-[10px] text-muted-foreground mt-0.5">On orders over ₦1,600</div>
          </div>
        </div>
      </motion.div>

      <motion.div
        animate={{ y: [0, 14, 0] }}
        transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
        className="absolute -bottom-4 -right-6 z-20"
      >
        <div className="glass-strong rounded-xl px-3.5 py-2.5 flex items-center gap-2 shadow-lg">
          <div className="rounded-lg bg-brand-gradient p-1.5">
            <Star className="h-4 w-4 text-white fill-white" />
          </div>
          <div>
            <div className="text-xs font-semibold leading-none">4.9 / 5.0</div>
            <div className="text-[10px] text-muted-foreground mt-0.5">200+ reviews</div>
          </div>
        </div>
      </motion.div>

      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        className="absolute top-1/3 -right-10 z-20"
      >
        <div className="glass-strong rounded-xl px-3 py-2 flex items-center gap-2 shadow-lg">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <div className="text-xs font-semibold">Secure Pay</div>
        </div>
      </motion.div>

      {/* Main mockup card */}
      <div className="relative glass-strong rounded-3xl p-5 shadow-2xl overflow-hidden">
        {/* Top gradient strip */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-brand-gradient" />

        {/* Header */}
        <div className="flex items-center justify-between mb-4 pt-2">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-9 w-9" />
            <div>
              <div className="text-sm font-bold leading-none">Grox Online Store</div>
              <div className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-75 animate-ping" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-primary" />
                </span>
                Live • Open now
              </div>
            </div>
          </div>
          <Badge className="bg-brand-gradient text-white border-0 hover:opacity-90">
            <Sparkles className="h-3 w-3" />
            New
          </Badge>
        </div>

        {/* Search bar mockup */}
        <div className="glass rounded-xl px-3 py-2.5 mb-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ShoppingBag className="h-3.5 w-3.5" />
          <span>Search 1,600+ products…</span>
        </div>

        {/* Product rows */}
        <div className="space-y-2">
          {products.map((p, i) => (
            <motion.div
              key={p.name}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.5 + i * 0.12, duration: 0.4 }}
              className="group flex items-center gap-3 rounded-xl bg-background/60 hover:bg-brand-soft border border-border/60 p-2.5 transition-all cursor-pointer"
            >
              <div className="h-9 w-9 rounded-lg bg-brand-soft flex items-center justify-center shrink-0">
                <p.icon className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold truncate">{p.name}</div>
                <div className="text-[10px] text-muted-foreground">{p.weight}</div>
              </div>
              <div className="text-xs font-bold text-brand-gradient">{p.price}</div>
              <div className="rounded-lg bg-brand-gradient p-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                <ArrowRight className="h-3.5 w-3.5 text-white" />
              </div>
            </motion.div>
          ))}
        </div>

        {/* Footer cart */}
        <div className="mt-4 pt-4 border-t border-border/60 flex items-center justify-between">
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Cart total</div>
            <div className="text-lg font-bold text-brand-gradient">₦9,700</div>
          </div>
          <Button className="h-9 bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand text-xs font-semibold">
            <ShoppingCart className="h-3.5 w-3.5" />
            Checkout
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ============================================================
   Trust marquee  infinite scrolling strip
   ============================================================ */

function TrustMarquee() {
  const items = [...TRUST_ITEMS, ...TRUST_ITEMS]
  return (
    <div className="relative z-10 mt-14 sm:mt-20 lg:mt-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="glass rounded-2xl py-4 overflow-hidden relative">
        <div className="absolute left-0 top-0 bottom-0 w-16 bg-gradient-to-r from-background to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-16 bg-gradient-to-l from-background to-transparent z-10 pointer-events-none" />
        <motion.div
          animate={{ x: ['0%', '-50%'] }}
          transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
          className="flex gap-10 whitespace-nowrap will-change-transform"
        >
          {items.map((item, i) => (
            <div
              key={`${item.label}-${i}`}
              className="flex items-center gap-2 shrink-0"
            >
              <item.icon className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium text-muted-foreground">{item.label}</span>
              <span className="text-primary/30 ml-6">•</span>
            </div>
          ))}
        </motion.div>
      </div>
    </div>
  )
}

/* ============================================================
   Section heading  reusable
   ============================================================ */

function SectionHeading({
  eyebrow,
  title,
  highlight,
  description,
  align = 'center',
}: {
  eyebrow: string
  title: string
  highlight?: string
  description?: string
  align?: 'center' | 'left'
}) {
  const alignClass = align === 'center' ? 'text-center mx-auto' : 'text-left'
  return (
    <motion.div
      variants={containerStagger}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-80px' }}
      className={`max-w-2xl ${alignClass}`}
    >
      <motion.div variants={fadeUp} className={`inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-xs font-medium text-primary mb-4`}>
        <Sparkles className="h-3 w-3" />
        {eyebrow}
      </motion.div>
      <motion.h2
        variants={fadeUp}
        custom={1}
        className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight"
      >
        {title} {highlight && <span className="text-brand-gradient">{highlight}</span>}
      </motion.h2>
      {description && (
        <motion.p
          variants={fadeUp}
          custom={2}
          className="mt-4 text-base sm:text-lg text-muted-foreground leading-relaxed"
        >
          {description}
        </motion.p>
      )}
    </motion.div>
  )
}

/* ============================================================
   Features section
   ============================================================ */

function FeaturesSection() {
  return (
    <section id="features" className="relative py-16 sm:py-20 lg:py-28 scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Why shop with us"
          title="Everything you love about"
          highlight="your supermarket."
          description="Built for the modern Nigerian shopper  convenience, quality, and trust, delivered with every order."
        />

        <motion.div
          variants={containerStagger}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          className="mt-12 sm:mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
        >
          {FEATURES.map((feature, i) => (
            <motion.div key={feature.title} variants={scaleIn} custom={i}>
              <Card className="group relative h-full glass border-border/60 hover:border-primary/40 transition-all duration-300 hover:-translate-y-1 hover:glow-brand overflow-hidden">
                {/* Top gradient strip on hover */}
                <div className="absolute inset-x-0 top-0 h-1 bg-brand-gradient opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                <CardContent className="p-6 flex flex-col items-start gap-4">
                  <div className={`rounded-xl bg-gradient-to-br ${feature.accent} p-3 text-white shadow-lg group-hover:scale-110 transition-transform duration-300`}>
                    <feature.icon className="h-6 w-6" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-semibold text-base sm:text-lg tracking-tight">
                      {feature.title}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {feature.desc}
                    </p>
                  </div>
                  <div className="mt-auto pt-2 flex items-center gap-1 text-xs font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                    Learn more
                    <ChevronRight className="h-3 w-3" />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

/* ============================================================
   Categories showcase
   ============================================================ */

function CategoriesSection() {
  const router = useRouter()
  const goShop = () => router.push('/shop')

  return (
    <section id="categories" className="relative py-16 sm:py-20 lg:py-28 scroll-mt-24 bg-brand-soft">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Browse the aisles"
          title="Shop by"
          highlight="category."
          description="From farm-fresh produce to pantry staples and household essentials  find exactly what you need in seconds."
        />

        <motion.div
          variants={containerStagger}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          className="mt-12 sm:mt-14 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
        >
          {CATEGORIES.map((cat, i) => (
            <motion.button
              key={cat.name}
              variants={scaleIn}
              custom={i}
              onClick={goShop}
              className="group relative text-left"
            >
              <Card className="h-full glass border-border/60 hover:border-primary/40 transition-all duration-300 hover:-translate-y-1 hover:glow-brand overflow-hidden cursor-pointer">
                <CardContent className="p-5 flex flex-col gap-3">
                  <div className="relative">
                    <div className="absolute inset-0 bg-brand-gradient blur-md opacity-0 group-hover:opacity-40 transition-opacity duration-300 rounded-xl" />
                    <div className="relative rounded-xl bg-brand-soft p-3 w-fit group-hover:bg-brand-gradient transition-all duration-300">
                      <cat.icon className="h-6 w-6 text-primary group-hover:text-white transition-colors duration-300" />
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <h3 className="font-semibold text-sm sm:text-base tracking-tight">
                      {cat.name}
                    </h3>
                    <p className="text-xs text-muted-foreground">{cat.tag}</p>
                  </div>
                  <div className="flex items-center justify-between pt-1 mt-auto">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {cat.count}
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </div>
                </CardContent>
              </Card>
            </motion.button>
          ))}
        </motion.div>

        <motion.div
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          className="mt-10 flex justify-center"
        >
          <Button
            onClick={goShop}
            size="lg"
            className="h-12 px-6 bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand font-semibold"
          >
            View all products
            <ArrowRight className="h-4 w-4" />
          </Button>
        </motion.div>
      </div>
    </section>
  )
}

/* ============================================================
   About section
   ============================================================ */

function AboutSection() {
  const router = useRouter()
  const goShop = () => router.push('/shop')

  const highlights = [
    'Locally owned and proudly Nigerian',
    'Fresh produce sourced daily from trusted farms',
    'Trusted by 2,000+ households in Ilesha & beyond',
    'Modern POS & ERP systems for fast, accurate checkout',
    'Friendly, knowledgeable staff ready to help',
    'Online ordering with same-day delivery',
  ]

  return (
    <section id="about" className="relative py-16 sm:py-20 lg:py-28 scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          {/* LEFT  copy */}
          <motion.div
            variants={containerStagger}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: '-80px' }}
          >
            <motion.div
              variants={fadeUp}
              className="inline-flex items-center gap-2 rounded-full glass px-3 py-1 text-xs font-medium text-primary mb-4"
            >
              <Store className="h-3 w-3" />
              Our story
            </motion.div>
            <motion.h2
              variants={fadeUp}
              custom={1}
              className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight"
            >
              More than a store {' '}
              <span className="text-brand-gradient">a part of the community.</span>
            </motion.h2>
            <motion.p
              variants={fadeUp}
              custom={2}
              className="mt-5 text-base sm:text-lg text-muted-foreground leading-relaxed"
            >
              {STORE_INFO.name} is a proudly Nigerian supermarket based in the heart of
              Ilesha, Osun State. For years, we have served our community with fresh
              groceries, quality products, and a genuine commitment to customer
              happiness. Now we are bringing that same trusted experience online  so
              you can shop the aisles you love, anytime, from anywhere.
            </motion.p>

            <motion.ul
              variants={containerStagger}
              className="mt-6 grid sm:grid-cols-2 gap-2.5"
            >
              {highlights.map((h, i) => (
                <motion.li
                  key={h}
                  variants={fadeUp}
                  custom={i}
                  className="flex items-start gap-2.5"
                >
                  <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  <span className="text-sm text-foreground/90 leading-snug">{h}</span>
                </motion.li>
              ))}
            </motion.ul>

            <motion.div
              variants={fadeUp}
              custom={3}
              className="mt-8 flex flex-col sm:flex-row gap-3"
            >
              <Button
                onClick={goShop}
                size="lg"
                className="h-12 px-6 bg-brand-gradient hover:opacity-90 text-white border-0 glow-brand font-semibold"
              >
                Start shopping
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                onClick={() => document.getElementById('location')?.scrollIntoView({ behavior: 'smooth' })}
                size="lg"
                variant="outline"
                className="h-12 px-6 glass border-border hover:bg-brand-soft font-medium"
              >
                <MapPin className="h-4 w-4 text-primary" />
                Visit our store
              </Button>
            </motion.div>
          </motion.div>

          {/* RIGHT  visual stat cards */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            <div className="absolute -inset-4 bg-brand-gradient opacity-15 blur-[80px] rounded-[2rem]" />
            <div className="relative grid grid-cols-2 gap-4">
              {/* Big stat card */}
              <div className="col-span-2 glass-strong rounded-2xl p-6 relative overflow-hidden">
                <div className="absolute inset-x-0 top-0 h-1.5 bg-brand-gradient" />
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">
                      Serving since
                    </div>
                    <div className="text-2xl font-bold text-brand-gradient mt-1">Nov 2025</div>
                    <div className="text-sm text-muted-foreground mt-1">
                      Proudly serving Ilesha
                    </div>
                  </div>
                  <div className="hidden sm:flex rounded-xl bg-brand-gradient p-3 glow-brand">
                    <Store className="h-7 w-7 text-white" />
                  </div>
                </div>
              </div>

              {/* Stat tile 1 */}
              <div className="glass rounded-2xl p-5">
                <Package className="h-5 w-5 text-primary mb-2" />
                <div className="text-2xl font-bold">1,600+</div>
                <div className="text-xs text-muted-foreground">Products available</div>
              </div>

              {/* Stat tile 2 */}
              <div className="glass rounded-2xl p-5">
                <Heart className="h-5 w-5 text-primary mb-2" />
                <div className="text-2xl font-bold">200+</div>
                <div className="text-xs text-muted-foreground">Happy customers</div>
              </div>

              {/* Stat tile 3 */}
              <div className="glass rounded-2xl p-5">
                <Truck className="h-5 w-5 text-primary mb-2" />
                <div className="text-2xl font-bold">30 min</div>
                <div className="text-xs text-muted-foreground">Avg. delivery</div>
              </div>

              {/* Stat tile 4 */}
              <div className="glass rounded-2xl p-5">
                <Star className="h-5 w-5 text-primary mb-2" />
                <div className="text-2xl font-bold">4.9★</div>
                <div className="text-xs text-muted-foreground">Customer rating</div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

/* ============================================================
   Testimonials section
   ============================================================ */



/* ============================================================
   Location section with Google Maps embed
   ============================================================ */

function LocationSection() {
  return (
    <section id="location" className="relative py-16 sm:py-20 lg:py-28 scroll-mt-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Find us"
          title="Visit our"
          highlight="store in Ilesha."
          description="Come say hello  we are right on Imo-Akure Road. Or shop online and let us bring the store to you."
        />

        <div className="mt-12 sm:mt-14 grid lg:grid-cols-[1.3fr_1fr] gap-6 lg:gap-8 items-stretch">
          {/* Map */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            <div className="absolute -inset-3 bg-brand-gradient opacity-15 blur-[70px] rounded-[2rem]" />
            <Card className="relative glass-strong border-border/60 overflow-hidden p-0 h-full min-h-[320px] sm:min-h-[420px]">
              <div className="absolute inset-x-0 top-0 h-1.5 bg-brand-gradient z-10" />
              <iframe
                title="Grox Shopping Store location  Ilesha, Osun State, Nigeria"
                src={STORE_INFO.mapsEmbed}
                className="w-full h-full min-h-[320px] sm:min-h-[420px] grayscale-[0.2]"
                style={{ border: 0 }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </Card>
          </motion.div>

          {/* Info card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="h-full glass-strong border-border/60 overflow-hidden">
              <div className="h-1.5 bg-brand-gradient" />
              <CardContent className="p-6 sm:p-7 flex flex-col gap-5">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-brand-gradient p-2.5 text-white glow-brand shrink-0">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Store address
                    </div>
                    <div className="text-base font-semibold mt-0.5 leading-snug">
                      {STORE_INFO.address}
                    </div>
                    <a
                      href={STORE_INFO.mapsLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80 mt-1.5 font-medium"
                    >
                      Open in Google Maps
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="h-px bg-border/60" />

                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-brand-soft p-2.5 shrink-0">
                    <Clock className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Opening hours
                    </div>
                    <div className="text-sm font-medium mt-0.5 leading-relaxed">
                      {STORE_INFO.hours}
                    </div>
                  </div>
                </div>

                <div className="h-px bg-border/60" />

                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-brand-soft p-2.5 shrink-0">
                    <Phone className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Call us
                    </div>
                    <a
                      href={STORE_INFO.phoneHref}
                      className="text-base font-semibold mt-0.5 block hover:text-primary transition-colors"
                    >
                      {STORE_INFO.phone}
                    </a>
                  </div>
                </div>

                <div className="h-px bg-border/60" />

                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-brand-soft p-2.5 shrink-0">
                    <Mail className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Email us
                    </div>
                    <a
                      href={STORE_INFO.emailHref}
                      className="text-base font-semibold mt-0.5 block hover:text-primary transition-colors"
                    >
                      {STORE_INFO.email}
                    </a>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap gap-2">
                  {SOCIAL_LINKS.map((s) => (
                    <a
                      key={s.name}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`group inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium transition-all ${s.hover}`}
                      aria-label={s.name}
                    >
                      <s.icon className="h-3.5 w-3.5" />
                      {s.name}
                    </a>
                  ))}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

/* ============================================================
   CTA banner  final push to shop
   ============================================================ */

function CtaBanner() {
  const router = useRouter()
  const goShop = () => router.push('/shop')
  const goLogin = () => router.push('/login')

  return (
    <section id="contact" className="relative py-16 sm:py-20 lg:py-28 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl bg-brand-animated p-8 sm:p-12 lg:p-16 text-center shadow-2xl"
        >
          {/* Decorative overlay */}
          <div className="absolute inset-0 bg-grid-pattern opacity-10" />
          <div className="pointer-events-none absolute -top-20 -left-20 h-60 w-60 rounded-full bg-white/20 blur-[80px]" />
          <div className="pointer-events-none absolute -bottom-20 -right-20 h-60 w-60 rounded-full bg-white/20 blur-[80px]" />

          <div className="relative z-10 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 backdrop-blur-sm px-3.5 py-1.5 text-xs font-semibold text-white mb-5">
              <Sparkles className="h-3.5 w-3.5" />
              Ready when you are
            </div>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-tight">
              Start shopping in seconds.
            </h2>
            <p className="mt-4 text-base sm:text-lg text-white/90 leading-relaxed">
              No account needed to browse. Pick your groceries, place your order, and
              we will handle the rest. Or log in as staff to access the dashboard.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
              <Button
                onClick={goShop}
                size="lg"
                className="h-12 px-7 text-base bg-white text-primary hover:bg-white/90 border-0 font-semibold shadow-lg w-full sm:w-auto"
              >
                <ShoppingBag className="h-5 w-5" />
                Shop Now
                <ArrowRight className="h-5 w-5" />
              </Button>
              <Button
                onClick={goLogin}
                size="lg"
                className="h-12 px-6 text-base bg-white/10 backdrop-blur-sm text-white border border-white/30 hover:bg-white/20 font-medium w-full sm:w-auto"
              >
                <ShieldCheck className="h-4 w-4" />
                Staff Login
              </Button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/* ============================================================
   Footer
   ============================================================ */

function Footer() {
  const router = useRouter()
  const goShop = () => router.push('/shop')
  const goLogin = () => router.push('/login')
  const scrollTo = useSmoothScroll()

  return (
    <footer className="relative pt-16 pb-8 border-t border-border/60 bg-brand-soft">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand + socials */}
          <div className="space-y-4 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2.5">
              <BrandMark className="h-10 w-10" />
              <div>
                <div className="text-base font-bold tracking-tight leading-none">
                  Grox
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">Shopping Store</div>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
              {STORE_INFO.tagline} Your trusted supermarket in Ilesha, Osun State 
              now online and ready to serve you.
            </p>
            <div className="flex gap-2 pt-1">
              {SOCIAL_LINKS.map((s) => (
                <a
                  key={s.name}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.name}
                  className={`group inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background transition-all ${s.hover}`}
                >
                  <s.icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>

          {/* Quick links */}
          <div>
            <h4 className="text-sm font-semibold mb-4">Explore</h4>
            <ul className="space-y-2.5">
              {NAV_LINKS.map((link) => (
                <li key={link.id}>
                  <button
                    onClick={() => scrollTo(link.id)}
                    className="text-sm text-muted-foreground hover:text-primary transition-colors text-left"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Account */}
          <div>
            <h4 className="text-sm font-semibold mb-4">Account</h4>
            <ul className="space-y-2.5">
              <li>
                <button
                  onClick={goShop}
                  className="text-sm text-muted-foreground hover:text-primary transition-colors text-left"
                >
                  Shop online
                </button>
              </li>
              <li>
                <button
                  onClick={goLogin}
                  className="text-sm text-muted-foreground hover:text-primary transition-colors text-left"
                >
                  Staff login
                </button>
              </li>
              <li>
                <a
                  href={STORE_INFO.mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Store directions
                </a>
              </li>
              <li>
                <a
                  href={SOCIAL_LINKS[0].href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  WhatsApp support
                </a>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-sm font-semibold mb-4">Get in touch</h4>
            <ul className="space-y-3">
              <li className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span className="text-sm text-muted-foreground leading-snug">
                  {STORE_INFO.address}
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-primary shrink-0" />
                <a
                  href={STORE_INFO.phoneHref}
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  {STORE_INFO.phone}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-primary shrink-0" />
                <a
                  href={STORE_INFO.emailHref}
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  {STORE_INFO.email}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span className="text-sm text-muted-foreground leading-snug">
                  {STORE_INFO.hours}
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 pt-6 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground text-center sm:text-left">
            © {new Date().getFullYear()} {STORE_INFO.name}. All rights reserved.
            {' '}
            <span className="hidden sm:inline">Proudly serving Ilesha, Osun State, Nigeria.</span>
          </p>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            Secure shopping powered by {APP_NAME}
          </div>
        </div>
      </div>
    </footer>
  )
}

/* ============================================================
   WhatsApp floating action button
   ============================================================ */

function WhatsAppFab() {
  return (
    <motion.a
      href={SOCIAL_LINKS[0].href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ delay: 1, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.95 }}
      className="fixed bottom-5 right-5 z-40 group"
    >
      <span className="absolute inset-0 rounded-full bg-[oklch(0.62_0.17_150)] opacity-60 animate-ping" />
      <span className="relative inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-[oklch(0.62_0.17_150)] text-white shadow-xl glow-brand">
        <MessageCircle className="h-6 w-6 sm:h-7 sm:w-7" />
      </span>
      <span className="absolute right-full mr-3 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg glass-strong px-3 py-1.5 text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        Chat with us
      </span>
    </motion.a>
  )
}

/* ============================================================
   Main LandingView
   ============================================================ */

export function LandingView() {
  return (
    <div className="relative min-h-screen w-full bg-background overflow-x-hidden pb-14 md:pb-0">
      <Navbar />
      <main>
        <Hero />
        <FeaturesSection />
        <CategoriesSection />
        <AboutSection />
        {/* Testimonials removed */}
        <LocationSection />
        <CtaBanner />
      </main>
      <Footer />
      <WhatsAppFab />
      <MobileBottomNav />
    </div>
  )
}

export default LandingView