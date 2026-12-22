// Use only the unfiltered PLP. One visible product is the positive control
// for the selected capacity, even if the listing initially renders only a page.
function selectCapacity(listing) {
  if (!listing?.left || listing.checked !== false || listing.selected?.length !== 0 ||
      !Number.isInteger(listing.count) || listing.count < 2) return null;
  const { available, capacities, skus } = listing;
  const choices = available.filter(label => /^\d+\s*L$/i.test(label) &&
    available.indexOf(label) === available.lastIndexOf(label) && capacities.includes(label));
  choices.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  for (const capacity of choices) {
    const sku = skus.find((code, index) => code && capacities[index] === capacity);
    if (sku) return { capacity, sku, initial: listing.count };
  }
  return null;
}

function matchesSelection(selection, listing) {
  return !!listing?.checked && listing.selected?.length === 1 && listing.selected[0] === selection.capacity &&
    listing.capacity === selection.capacity && Number.isInteger(listing.count) &&
    listing.count > 0 && listing.count < selection.initial && listing.capacities.length === listing.count &&
    listing.capacities.every(value => value === selection.capacity) && listing.skus.includes(selection.sku);
}

module.exports = { selectCapacity, matchesSelection };
