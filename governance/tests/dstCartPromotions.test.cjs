const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const {validateBogoCart,validatePeBogoCart}=require('../../flows/pe/bogoEvidence.cjs');
const base=currency=>({totalPrice:{value:100,currencyIso:currency},entries:[{product:{code:'SOURCE'},quantity:1,totalPrice:{value:100}},{product:{code:'GIFT'},quantity:1,giveAway:true,basePrice:{value:0},totalPrice:{value:0}}],promotions:['BOGO producto gratis']});
for(const currency of ['MXN','PEN','COP','CLP'])test(`${currency} BOGO requires exact paid source, proportional zero-price native gifts and currency`,()=>{
 assert.equal(validateBogoCart(base(currency),'SOURCE',null,currency).currency,currency);
 for(const mutate of [x=>x.entries[1].giveAway=false,x=>x.entries[1].quantity=2,x=>x.entries[1].basePrice.value=1,x=>x.totalPrice.currencyIso='USD',x=>x.entries.push(x.entries[0]),x=>x.totalPrice.value=101]){const model=base(currency);mutate(model);assert.throws(()=>validateBogoCart(model,'SOURCE',null,currency));}
});
test('legacy PE wrapper rejects another currency and keeps its proven return contract',()=>{assert.equal(validatePeBogoCart(base('PEN'),'SOURCE').currency,'PEN');assert.throws(()=>validatePeBogoCart(base('COP'),'SOURCE'),/not proven/);});
const source=fs.readFileSync('flows/smb/dstCartPromotions.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
function fixture({action='bogo',models=[base('MXN')],visible=true,deleteVisible=true,code='SYNTHETIC-VALID',market='MX',giftLabelCount=1}={}){
 const calls=[];const node=(present=visible)=>({visible:present,count:giftLabelCount,getByText(){return node()},getByPlaceholder(){return node()},or(){return this},first(){return this},filter(){return this},locator(){return this},getByRole(role){return node(role==='button'?deleteVisible:visible)},async fill(value){calls.push(value==='INVALID-QA-COUPON-999'?'invalid':'valid')},async click(){calls.push('apply')}});
 const page={getByRole:()=>node(),getByText:()=>node()},cart={sku:'SOURCE',orderSummaryTitle:node()};let index=0;
 const expect=value=>({toEqual:expected=>assert.deepEqual(JSON.parse(JSON.stringify(value)),JSON.parse(JSON.stringify(expected))),async toHaveCount(n){assert.equal(value.count,n)},async toBeVisible(options){
   if(value===cart.orderSummaryTitle && action==='vat') calls.push('summary-'+(options?.timeout ?? 'default'));
   assert.equal(value.visible,true);
 }});
 const api=vm.runInNewContext(source+'\nrefreshCommercialCart=async()=>models[Math.min(index++,models.length-1)];({runCartPromotionCase})',{URL,expect,models,index:0,bogo:{validateBogoCart},presentation:{findCartItemBySku:async()=>node()},runtime:{getEppRuntimeData:()=>null},process:{env:{DST_MX_VALID_VOUCHER:code}},priceRow:async(p,label,tax)=>{assert.ok(label.test('IVA'));calls.push('tax-'+tax.value)}});
 return{calls,run:()=>api.runCartPromotionCase(page,cart,{environment:'S2'},{market,store:'BASE_STORE',action,deleteControl:true})};
}
test('BOGO requires public meaningful message, visible gift and required native delete button',async()=>{
 await fixture().run();
 for(const options of [{visible:false},{deleteVisible:false},{giftLabelCount:0},{models:[{...base('MXN'),promotions:[]}]},{models:[{...base('MXN'),promotions:['Envío gratis']}]}])await assert.rejects(fixture(options).run());
});
test('VAT requires monetary backend readback in market currency and the actual summary tax row',async()=>{
 const model={totalTax:{value:18,currencyIso:'PEN'}};
 const valid=fixture({action:'vat',market:'PE',models:[model]});
 await valid.run();
 assert.deepEqual(valid.calls,['summary-30000','tax-18']);
 const other=fixture({action:'vat',market:'MX',models:[{totalTax:{value:16,currencyIso:'MXN'}}]});
 await other.run();
 assert.deepEqual(other.calls,['summary-default','tax-16']);
 for(const totalTax of [undefined,{value:-1,currencyIso:'PEN'},{value:18,currencyIso:'COP'}])await assert.rejects(fixture({action:'vat',market:'PE',models:[{totalTax}]}).run(),/VAT_READBACK_INVALID/);
 await assert.rejects(fixture({action:'vat',market:'PE',models:[model],visible:false}).run());
});
const voucherModel=(vouchers=[],value=100)=>({vouchers,totalPrice:{value,currencyIso:'MXN'},totalDiscounts:{value:100-value,currencyIso:'MXN'}});
test('voucher proves valid application and invalid rejection with unchanged accepted backend pricing',async()=>{
 const accepted=voucherModel(['SYNTHETIC-VALID'],90);const f=fixture({action:'voucher',models:[voucherModel(),accepted,accepted]});await f.run();assert.deepEqual(f.calls,['valid','apply','invalid','apply']);
 for(const options of [{code:''},{models:[voucherModel(['EXISTING'])]},{models:[voucherModel(),voucherModel()]},{models:[voucherModel(),accepted,voucherModel(['INVALID-QA-COUPON-999'],0)]},{visible:false}])await assert.rejects(fixture({action:'voucher',...options}).run());
});

test('guest Cart reuses only the six reviewed any-guest contracts and existing market add flows',async()=>{
 const text=fs.readFileSync('flows/smb/dstGuestCart.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');const calls=[];
 const run=vm.runInNewContext(text+'\nwithDstGuestCart;',{withDstGuestScenario:async(b,i,m,id,fn)=>{calls.push('anonymous-'+m);return fn({},{});},prepareMxQstCart:async()=>calls.push('mx-add'),addConfiguredProductToPeCart:async()=>calls.push('pe-add'),addConfiguredProductToCoCart:async()=>calls.push('co-add')});
 for(const [m,id] of [['MX','SAM-24976'],['PE','SAM-25078'],['CO','SAM-24887']])await run({}, {},m,id,async({addCart})=>addCart());assert.deepEqual(calls,['anonymous-MX','mx-add','anonymous-PE','pe-add','anonymous-CO','co-add']);
 for(const [m,id] of [['CO','SAM-24934'],['MX','SAM-24887'],['MX','SAM-25045'],['PE','SAM-24976']])await assert.rejects(run({}, {},m,id,()=>assert.fail('unreviewed guest journey')),/SCOPE_NOT_REVIEWED/);
});
test('same-SKU gift cannot pass from the single rendered paid row',async()=>{
 const model=base('MXN');model.entries[1].product.code='SOURCE';await fixture({models:[model],giftLabelCount:2}).run();await assert.rejects(fixture({models:[model],giftLabelCount:1}).run());
});

test('CO requires a new, exact invalid voucher message after the click and rejects unrelated notices', async () => {
  const co = { id: 'SAM-24887', market: 'CO', store: 'BASE_STORE' };
  const message = 'Ingresa un código válido.';
  async function exercise(entry, after, before = '') {
    let text = before, filled = false;
    const locate = matcher => ({
      matches: () => matcher(text),
      or(other) { return locate(value => matcher(value) || other.matches()); },
      filter() { return this; }, first() { return this; },
    });
    const page = {
      getByText: pattern => locate(value => pattern.test(value)),
      getByRole(role) {
        assert.equal(role, 'main');
        return { getByText: (label, options) => locate(value => options.exact && label === value) };
      },
    };
    const expect = locator => ({
      toHaveCount: count => assert.equal(Number(locator.matches()), count),
      toBeVisible: () => assert.ok(locator.matches()),
    });
    const applyInvalid = vm.runInNewContext(source + '\napplyInvalidCartVoucher;', { expect });
    await applyInvalid(page, entry, {
      fill: value => { assert.equal(value, 'INVALID-QA-COUPON-999'); filled = true; },
    }, {
      click: () => { assert.ok(filled); text = after; },
    });
  }
  await exercise(co, message);
  await exercise(co, 'Cupón inválido');
  await assert.rejects(exercise(co, message, message));
  for (const other of ['', 'Cupón de descuento', 'Ingresa un código válido. Otro aviso', 'Error de red']) {
    await assert.rejects(exercise(co, other));
  }
  for (const patch of [{ id: 'SAM-24976' }, { market: 'PE' }, { store: 'EPP' }]) {
    await assert.rejects(exercise({ ...co, ...patch }, message));
  }
});
