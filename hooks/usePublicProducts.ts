import { useState, useEffect } from 'react';
import { modularDb } from '../services/firebaseConfig';
import { collection, onSnapshot } from 'firebase/firestore';
import { Product } from '../types';
import { withFilamentImageCutout } from '../src/domain/filamentImageOverrides';

export const usePublicProducts = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isActive = true;
    let loadingTimeout: NodeJS.Timeout;

    // Timeout de segurança: Se em 5 segundos não carregar, assume falha.
    loadingTimeout = setTimeout(() => {
        if (isActive && loading) {
            console.warn("Timeout ao carregar produtos do Firebase.");
            setProducts([]);
            setLoading(false);
        }
    }, 5000);

    // Acede à coleção pública 'products_public'
    const unsubscribe = onSnapshot(
      collection(modularDb, 'products_public'),
      (snapshot) => {
        if (!isActive) return;
        clearTimeout(loadingTimeout);
        
        const items: Product[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          // Use the docId as a fallback if 'id' field is missing
          const docIdNum = parseInt(doc.id, 10);
          const productId = (data.id !== undefined && data.id !== null) ? Number(data.id) : (isNaN(docIdNum) ? null : docIdNum);
          
          if (data && productId !== null) {
             const product = withFilamentImageCutout({ ...data, id: productId } as Product);
             items.push(product);
          } else {
            console.warn(`[usePublicProducts] Documento '${doc.id}' foi ignorado por não ter um ID válido.`);
          }
        });

        if (items.length === 0) {
            console.log("Base de dados vazia para produtos.");
            setProducts([]);
        } else {
            // Ordena por ID decrescente (mais recentes primeiro)
            items.sort((a, b) => b.id - a.id);
            setProducts(items);
        }
        setLoading(false);
      },
      (err) => {
        console.warn("A usar produtos de fallback devido a erro:", err);
        clearTimeout(loadingTimeout);
        if (isActive) {
            setProducts([]);
            setLoading(false);
        }
      }
    );

    return () => {
        isActive = false;
        clearTimeout(loadingTimeout);
        unsubscribe();
    };
  }, []);

  return { products, loading };
};
