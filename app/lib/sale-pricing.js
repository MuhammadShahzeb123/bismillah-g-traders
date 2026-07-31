const saleUnits = [
  ["carton", "Carton"],
  ["piece", "Piece"],
  ["item", "Item"],
];

function positiveWhole(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function nonNegativeWhole(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function positiveMoney(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

export function roundUpPrice(value) {
  return Math.ceil(positiveMoney(value));
}

function hasStructuredQuantities(line) {
  return ["cartonQuantity", "pieceQuantity", "itemQuantity"].some((key) => line?.[key] !== undefined && line?.[key] !== null);
}

export const saleUnitOptions = saleUnits;

export function productPackaging(product) {
  return {
    piecesPerCarton: positiveWhole(product?.piecesPerCarton),
    itemsPerPiece: positiveWhole(product?.itemsPerPiece),
  };
}

export function itemsPerSaleUnit(product, saleUnit) {
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  if (saleUnit === "carton") return piecesPerCarton * itemsPerPiece;
  if (saleUnit === "piece") return itemsPerPiece;
  return 1;
}

export function saleUnitLabel(saleUnit, quantity = 1) {
  const label = (saleUnits.find(([value]) => value === saleUnit) || ["item", "Item"])[1];
  return Number(quantity) === 1 ? label : `${label}s`;
}

export function productSalePrices(product) {
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  const legacyItemPrice = positiveMoney(product?.itemPrice ?? product?.price);
  const legacyPiecePrice = positiveMoney(product?.piecePrice) || (legacyItemPrice * itemsPerPiece);
  const wholesaleCartonPrice = roundUpPrice(positiveMoney(product?.wholesaleCartonPrice) || positiveMoney(product?.cartonPrice) || legacyPiecePrice * piecesPerCarton);
  const retailCartonPrice = roundUpPrice(positiveMoney(product?.retailCartonPrice) || legacyPiecePrice * piecesPerCarton);
  const wholesalePiecePrice = roundUpPrice(wholesaleCartonPrice / piecesPerCarton);
  const wholesaleItemPrice = roundUpPrice(wholesalePiecePrice / itemsPerPiece);
  const retailPiecePrice = roundUpPrice(retailCartonPrice / piecesPerCarton);
  const retailItemPrice = roundUpPrice(retailPiecePrice / itemsPerPiece);

  return {
    wholesaleCartonPrice,
    retailCartonPrice,
    wholesalePiecePrice,
    wholesaleItemPrice,
    retailPiecePrice,
    retailItemPrice,
  };
}

export function priceForSaleUnit(product, saleUnit) {
  const prices = productSalePrices(product);
  if (saleUnit === "carton") return prices.wholesaleCartonPrice;
  if (saleUnit === "piece") return prices.retailPiecePrice;
  return prices.retailItemPrice;
}

/**
 * Half-retail is the midpoint between the wholesale and retail piece rates.
 * Store prices are expressed in PKR, so a fractional midpoint is rounded down
 * to the previous whole rupee (125 wholesale + 130 retail => 127 half-retail).
 */
export function halfRetailPiecePrice(product) {
  const { wholesalePiecePrice, retailPiecePrice } = productSalePrices(product);
  return Math.floor((wholesalePiecePrice + retailPiecePrice) / 2);
}

export function halfRetailPiecePriceRange(product) {
  const { wholesalePiecePrice, retailPiecePrice } = productSalePrices(product);
  return {
    min: Math.min(wholesalePiecePrice, retailPiecePrice),
    max: Math.max(wholesalePiecePrice, retailPiecePrice),
    suggested: halfRetailPiecePrice(product),
  };
}

export function validCustomHalfRetailPiecePrice(product, value) {
  if (value === undefined || value === null) return true;
  if (String(value).trim() === "") return false;
  const price = Number(value);
  const { min, max } = halfRetailPiecePriceRange(product);
  return Number.isInteger(price) && price >= min && price <= max;
}

export function lineQuantities(line) {
  if (hasStructuredQuantities(line)) {
    return {
      cartons: nonNegativeWhole(line?.cartonQuantity),
      pieces: nonNegativeWhole(line?.pieceQuantity),
      items: nonNegativeWhole(line?.itemQuantity),
    };
  }

  const quantity = nonNegativeWhole(line?.quantity);
  if (line?.saleUnit === "carton") return { cartons: quantity, pieces: 0, items: 0 };
  if (line?.saleUnit === "piece") return { cartons: 0, pieces: quantity, items: 0 };
  return { cartons: 0, pieces: 0, items: quantity };
}

export function lineQuantityLabel(line) {
  const { cartons, pieces, items } = lineQuantities(line);
  const parts = [];
  if (cartons) parts.push(`${cartons} ${saleUnitLabel("carton", cartons)}`);
  if (pieces) parts.push(`${pieces} ${saleUnitLabel("piece", pieces)}`);
  if (items) parts.push(`${items} ${saleUnitLabel("item", items)}`);
  return parts.join(" + ") || "0 Items";
}

export function itemQuantityForLine(line, product = line) {
  const quantities = lineQuantities(line);
  if (hasStructuredQuantities(line)) {
    return (quantities.cartons * itemsPerSaleUnit(product, "carton"))
      + (quantities.pieces * itemsPerSaleUnit(product, "piece"))
      + quantities.items;
  }

  const recorded = Number(line?.quantityInItems);
  if (Number.isFinite(recorded) && recorded > 0) return recorded;
  return Math.max(0, Number(line?.quantity) || 0) * itemsPerSaleUnit(product, line?.saleUnit || "item");
}

export function productPackFormula(product) {
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  const itemLabel = itemsPerPiece === 1 ? "item" : "items";
  const pieceLabel = piecesPerCarton === 1 ? "piece" : "pieces";
  return `${itemsPerPiece} ${itemLabel} x ${piecesPerCarton} ${pieceLabel}`;
}

export function primarySaleUnit(line) {
  const { cartons, pieces, items } = lineQuantities(line);
  if (cartons) return ["carton", cartons];
  if (pieces) return ["piece", pieces];
  return ["item", items];
}

/**
 * Calculates the price for one product line from the smallest stock unit up.
 * Cartons always use the saved wholesale carton price. Pieces and items are
 * priced at retail unless half-retail or wholesale is selected for the line.
 */
export function calculateSaleLine(product, line) {
  const quantities = lineQuantities(line);
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  const {
    wholesaleCartonPrice,
    retailCartonPrice,
    wholesalePiecePrice,
    wholesaleItemPrice,
    retailPiecePrice,
    retailItemPrice,
  } = productSalePrices(product);
  const suggestedHalfRetailPiecePrice = halfRetailPiecePrice(product);
  const halfRetailPrice = validCustomHalfRetailPiecePrice(product, line?.customHalfRetailPiecePrice)
    && line?.customHalfRetailPiecePrice !== undefined
    && line?.customHalfRetailPiecePrice !== null
    ? Number(line.customHalfRetailPiecePrice)
    : suggestedHalfRetailPiecePrice;
  const halfRetailItemPrice = roundUpPrice(halfRetailPrice / itemsPerPiece);
  const applyWholesaleRate = Boolean(line?.applyWholesaleRate);
  const applyHalfRetailRate = !applyWholesaleRate && Boolean(line?.applyHalfRetailRate);
  const loosePieceRate = applyWholesaleRate
    ? wholesalePiecePrice
    : applyHalfRetailRate
      ? halfRetailPrice
      : retailPiecePrice;
  const cartonSubtotal = quantities.cartons * wholesaleCartonPrice;
  const pieceSubtotal = quantities.pieces * loosePieceRate;
  const itemRate = applyWholesaleRate
    ? wholesaleItemPrice
    : applyHalfRetailRate
      ? halfRetailItemPrice
      : retailItemPrice;
  const itemSubtotal = quantities.items * itemRate;
  const [saleUnit, quantity] = primarySaleUnit({
    cartonQuantity: quantities.cartons,
    pieceQuantity: quantities.pieces,
    itemQuantity: quantities.items,
  });

  return {
    ...quantities,
    saleUnit,
    quantity,
    quantityInItems: (quantities.cartons * piecesPerCarton * itemsPerPiece)
      + (quantities.pieces * itemsPerPiece)
      + quantities.items,
    unit: lineQuantityLabel({
      cartonQuantity: quantities.cartons,
      pieceQuantity: quantities.pieces,
      itemQuantity: quantities.items,
    }),
    usesWholesaleRate: quantities.cartons > 0 || applyWholesaleRate,
    applyWholesaleRate,
    applyHalfRetailRate,
    pricingMode: applyWholesaleRate ? "wholesale" : applyHalfRetailRate ? "half-retail" : quantities.cartons > 0 ? "carton-and-retail" : "retail",
    wholesaleCartonPrice,
    retailCartonPrice,
    wholesalePiecePrice,
    wholesaleItemPrice,
    suggestedHalfRetailPiecePrice,
    halfRetailPiecePrice: halfRetailPrice,
    halfRetailItemPrice,
    retailPiecePrice,
    retailItemPrice,
    loosePieceRate,
    itemRate,
    unitPrice: quantities.cartons ? wholesaleCartonPrice : quantities.pieces ? loosePieceRate : itemRate,
    lineTotal: Math.ceil(cartonSubtotal + pieceSubtotal + itemSubtotal),
  };
}

export function createSaleLine(product, input = {}) {
  const quantities = lineQuantities(input);
  const calculated = calculateSaleLine(product, { ...input, ...{
    cartonQuantity: quantities.cartons,
    pieceQuantity: quantities.pieces,
    itemQuantity: quantities.items,
  } });
  return {
    ...product,
    ...input,
    cartonQuantity: calculated.cartons,
    pieceQuantity: calculated.pieces,
    itemQuantity: calculated.items,
    saleUnit: calculated.saleUnit,
    quantity: calculated.quantity,
    quantityInItems: calculated.quantityInItems,
    unit: calculated.unit,
    applyWholesaleRate: calculated.applyWholesaleRate,
    applyHalfRetailRate: calculated.applyHalfRetailRate,
    pricingMode: calculated.pricingMode,
    wholesaleCartonPrice: calculated.wholesaleCartonPrice,
    retailCartonPrice: calculated.retailCartonPrice,
    wholesalePiecePrice: calculated.wholesalePiecePrice,
    wholesaleItemPrice: calculated.wholesaleItemPrice,
    halfRetailPiecePrice: calculated.halfRetailPiecePrice,
    halfRetailItemPrice: calculated.halfRetailItemPrice,
    retailPiecePrice: calculated.retailPiecePrice,
    retailItemPrice: calculated.retailItemPrice,
    loosePieceRate: calculated.loosePieceRate,
    itemRate: calculated.itemRate,
    unitPrice: calculated.unitPrice,
    lineTotal: calculated.lineTotal,
  };
}

export function itemCostRate(product) {
  const cost = Number(product?.cost);
  return Number.isFinite(cost) && cost > 0 ? cost : priceForSaleUnit(product, "item");
}

export function stockRateForUnit(product, saleUnit) {
  return roundUpPrice(itemCostRate(product) * itemsPerSaleUnit(product, saleUnit));
}

/**
 * Stock receipts keep carton, piece, and item rates separate, while recording
 * one received-item total for the existing weighted-average inventory model.
 */
export function calculateStockReceiptLine(product, line) {
  const quantities = lineQuantities(line);
  const cartonRate = Number(line?.cartonRate);
  const pieceRate = Number(line?.pieceRate);
  const itemRate = Number(line?.itemRate);
  const safeCartonRate = Number.isFinite(cartonRate) && cartonRate >= 0 ? Math.ceil(cartonRate) : stockRateForUnit(product, "carton");
  const safePieceRate = Number.isFinite(pieceRate) && pieceRate >= 0 ? Math.ceil(pieceRate) : stockRateForUnit(product, "piece");
  const safeItemRate = Number.isFinite(itemRate) && itemRate >= 0 ? Math.ceil(itemRate) : stockRateForUnit(product, "item");
  const quantityInItems = itemQuantityForLine({
    cartonQuantity: quantities.cartons,
    pieceQuantity: quantities.pieces,
    itemQuantity: quantities.items,
  }, product);
  return {
    ...quantities,
    quantityInItems,
    unit: lineQuantityLabel({
      cartonQuantity: quantities.cartons,
      pieceQuantity: quantities.pieces,
      itemQuantity: quantities.items,
    }),
    cartonRate: safeCartonRate,
    pieceRate: safePieceRate,
    itemRate: safeItemRate,
    total: Math.ceil((quantities.cartons * safeCartonRate) + (quantities.pieces * safePieceRate) + (quantities.items * safeItemRate)),
  };
}

export function createStockReceiptLine(product, input = {}) {
  const quantities = lineQuantities(input);
  const calculated = calculateStockReceiptLine(product, {
    ...input,
    cartonQuantity: quantities.cartons,
    pieceQuantity: quantities.pieces,
    itemQuantity: quantities.items,
  });
  return {
    ...product,
    ...input,
    cartonQuantity: calculated.cartons,
    pieceQuantity: calculated.pieces,
    itemQuantity: calculated.items,
    cartonRate: calculated.cartonRate,
    pieceRate: calculated.pieceRate,
    itemRate: calculated.itemRate,
    quantityInItems: calculated.quantityInItems,
    unit: calculated.unit,
    lineTotal: calculated.total,
  };
}
