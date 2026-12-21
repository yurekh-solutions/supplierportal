import { Link } from 'react-router-dom';
import SEOHead from '@/components/SEOHead';

const site = 'https://ritzyardseller.com';
export const supplierOpportunities = [
  {
    path: '/sell-steel-products-online', label: 'Steel suppliers',
    heading: 'Sell steel products to procurement buyers in India',
    title: 'Sell Steel Products Online in India | RitzYard',
    description: 'Apply to supply TMT bars, mild steel sections, stainless steel sheets and related products to project buyers through RitzYard.',
    guidance: ['List your sections, grades, size ranges, and cut-to-length capabilities where applicable.', 'Prepare your order minimums, dispatch locations, and the mill test documents you can provide.', 'When responding to a relevant request, confirm quantities, lead time and delivery terms before quoting.'],
    buyerPath: '/products/mild-steel',
  },
  {
    path: '/sell-building-materials-online', label: 'Building material suppliers',
    heading: 'Sell building materials to procurement buyers in India',
    title: 'Sell Building Materials Online in India | RitzYard',
    description: 'Apply to supply cement, blocks, aggregates, plywood and other building materials to contractors and project buyers through RitzYard.',
    guidance: ['List your product types, unit sizes, dispatch locations, and areas you can serve.', 'Confirm minimum order quantities and whether you can fulfill scheduled or split deliveries.', 'For each inquiry, confirm the material specification, quantity, delivery location and unloading conditions before quoting.'],
    buyerPath: '/products/construction-materials',
  },
] as const;

type Opportunity = typeof supplierOpportunities[number];

export default function SupplierOpportunity({ opportunity }: { opportunity: Opportunity }) {
  return (
    <>
      <SEOHead title={opportunity.title} description={opportunity.description} canonicalUrl={`${site}${opportunity.path}`}
        structuredData={{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
          {'@type': 'ListItem', position: 1, name: 'Supplier portal', item: `${site}/`},
          {'@type': 'ListItem', position: 2, name: opportunity.label, item: `${site}${opportunity.path}`},
        ] }} />
      <header className="border-b bg-card px-4 py-5 sm:px-8">
        <nav className="mx-auto flex max-w-5xl items-center justify-between gap-4" aria-label="Main navigation">
          <Link to="/" className="text-xl font-bold">RitzYard Supplier Portal</Link>
          <Link to="/login" className="underline">Sign in</Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-8 sm:py-16">
        <p className="mb-4 text-sm font-semibold text-muted-foreground">{opportunity.label} · India</p>
        <h1 className="max-w-4xl text-4xl font-bold sm:text-5xl">{opportunity.heading}</h1>
        <p className="my-5 max-w-3xl text-lg text-muted-foreground">{opportunity.description}</p>
        <Link to="/onboarding" className="inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-primary-foreground">Start your supplier application</Link>
        <section className="my-8 rounded-2xl border bg-card p-6">
          <h2 className="mb-3 text-2xl font-semibold">Prepare your product and fulfilment details</h2>
          <ul className="list-disc space-y-2 pl-5">{opportunity.guidance.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
        <section className="max-w-3xl">
          <h2 className="mb-3 text-2xl font-semibold">How supplier applications work</h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Complete the application with your business and contact details, and provide the documents requested in the form.</li>
            <li>RitzYard reviews the submission. Follow the application instructions for updates and provide any additional information requested.</li>
            <li>After approval, keep your catalog current and respond to buyer inquiries that match what your business can supply.</li>
          </ol>
        </section>
      </main>
      <footer className="border-t px-4 py-6 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-3 text-sm">
          <Link to="/" className="underline">Supplier portal</Link>
          {supplierOpportunities.filter((item) => item !== opportunity).map((item) => <Link key={item.path} to={item.path} className="underline">{item.label}</Link>)}
          <a href={`https://ritzyard.com${opportunity.buyerPath}`} className="underline">Browse the buyer catalog</a>
          <Link to="/privacy-policy" className="underline">Privacy policy</Link>
        </div>
      </footer>
    </>
  );
}
