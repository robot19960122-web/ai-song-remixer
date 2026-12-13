export function RemixIcon({name}: {name: string}) {
  return <svg className="remix-icon" aria-hidden="true" focusable="false" width="24" height="24">
    <use href={`/brand/remix-icons.svg#${name}`} />
  </svg>;
}
