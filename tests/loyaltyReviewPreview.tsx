import React from 'react';
import { createRoot } from 'react-dom/client';
import StoreReviewCarousel, {type StoreReview} from '../components/StoreReviewCarousel';
import '../src/index.css';
const reviews:StoreReview[] = [
  {name:'Cliente A',date:'1',overall:5,response:5,shipping:5,comment:'Muito bom.'},
  {name:'Cliente B',date:'2',overall:5,response:5,shipping:5,comment:'Uma excelente experiência.'},
  {name:'Cliente C',date:'3',overall:5,response:5,shipping:5,comment:'Excelente atendimento, entrega e produtos. '.repeat(15)},
  {name:'Cliente D',date:'4',overall:5,response:5,shipping:5,comment:'Recomendo.'},
];
createRoot(document.getElementById('root')!).render(<main className="p-5"><StoreReviewCarousel reviews={reviews}/></main>);
