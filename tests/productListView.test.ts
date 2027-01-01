import assert from 'node:assert/strict';
import { defaultProductFilters, selectProductList, type ProductFilters } from '../src/features/admin/productListView';
import type { Product } from '../src/types/domain';
import type { StockGroup } from '../src/features/admin/adminTypes';

const products: Product[] = [
  {id:1,name:'Zeta TV',category:'TV',price:30,stock:99,availabilityMode:'AVAILABLE',image:'',description:''},
  {id:2,name:'Alfa Filamento',category:'Impressão 3D',price:20,stock:0,isPrivate:true,image:'',description:'',variants:[{name:'Dourado',displayName:'Gold',price:20}]},
  {id:3,name:'Áudio',category:'Áudio',price:10,stock:99,image:'',description:''},
  {id:4,name:'Beta',category:'TV',price:40,stock:1,image:'',description:''},
];
const groups = [{productId:2,available:4,reserved:1,incoming:0},{productId:3,available:0,reserved:2,incoming:3},{productId:4,available:1,reserved:0,incoming:5}] as StockGroup[];
const before = JSON.stringify({products,groups});
const ids = (filters:Partial<ProductFilters>={},search='') => selectProductList(products,groups,search,{...defaultProductFilters,...filters}).map(p=>p.id);
assert.deepEqual(ids(),[2,3,4,1]);
assert.deepEqual(ids({stock:'empty'}),[3,1], 'Uses Livre, not stale published stock or manual availability');
assert.deepEqual(ids({stock:'free'}),[2,4]);
assert.deepEqual(ids({stock:'reserved'}),[2,3]);
assert.deepEqual(ids({stock:'incoming'}),[3,4]);
assert.deepEqual(ids({stock:'free',visibility:'private'}),[2]);
assert.deepEqual(ids({stock:'reserved',visibility:'public'}),[3]);
assert.deepEqual(ids({stock:'incoming',category:'TV'}),[4]);
assert.deepEqual(ids({stock:'empty',visibility:'private'}),[]);
assert.deepEqual(ids({},' GOLD '),[2]);
assert.deepEqual(ids({},'audio'),[3]);
assert.deepEqual(ids({},'4'),[4]);
assert.deepEqual(ids({sort:'free-desc'}),[2,4,3,1]);
assert.deepEqual(ids({sort:'reserved-desc'}),[3,2,4,1]);
assert.deepEqual(ids({sort:'incoming-desc'}),[4,3,2,1]);
assert.deepEqual(ids({sort:'price-asc'}),[3,2,1,4]);
assert.deepEqual(ids({sort:'name-desc'}),[1,4,3,2]);
assert.equal(JSON.stringify({products,groups}),before,'Filtering and sorting never modify catalog or stock');
console.log('Admin product filters: combined visibility/stock/category/search, real free quantities, missing lots, deterministic ordering and immutable input: OK');
