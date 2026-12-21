# Temporary one-time offer visibility

Owner requested hiding the $4.99 single-export offer and recommending Plus. showSingleExport=false is the merchandising switch. Editor cards show Plus then Studio; pricing shows Plus, Studio, Free. Contextual WAV actions recommend Plus. The Single card is not rendered, and current public copy, metadata, FAQ and llms do not market that purchase. Existing credits remain valid; Stripe prices, legacy checkout continuation, fulfillment and account allowances are unchanged. No existing customer credit was removed. Re-enabling visibility requires restoring current copy and checking all entry points, not just flipping a flag.

Validation: production build, TypeScript, entitlement/billing tests and static SEO checks; verify home/pricing/about plus llms for hidden offer and Plus-first order after release. Private legacy credit explanations are retained without advertising the price.
