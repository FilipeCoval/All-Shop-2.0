import { useState, useEffect } from 'react';
import { modularDb } from '../services/firebaseConfig';
import { collection, onSnapshot } from 'firebase/firestore';
import { Product } from '../types';
import { withFilamentImageCutout } from '../src/domain/filamentImageOverrides';
import { initialPublicCatalog } from '../src/domain/initialPublicCatalog';

export const usePublicProducts = () => {
  const [initial] = useState(initialPublicCatalog);
  const [products, setProducts] = useState<Product[]>(() => (initial ?? []).map(withFilamentImageCutout).sort((a,b) => b.id - a.id));
  const [loading, setLoading] = useState(initial === null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    let loadingTimeout: NodeJS.Timeout;

    // Timeout de segurança: Se em 5 segundos não carregar, assume falha.
    loadingTimeout = setTimeout(() => {
        if (isActive && initial === null) {
            console.warn("Timeout ao carregar produtos do Firebase.");
            setError('O carregamento dos produtos está a demorar mais do que o esperado.');
            setLoading(false);
        }
    }, 5000);

    // Acede à coleção pública 'products_public'
    const unsubscribe = onSnapshot(
      collection(modularDb, 'products_public'),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!isActive) return;
        if (initial !== null && snapshot.metadata.fromCache) return;
        // An empty offline cache is not proof of an empty public catalog.
        if (snapshot.empty && snapshot.metadata.fromCache) return;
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
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.warn("A usar produtos de fallback devido a erro:", err);
        clearTimeout(loadingTimeout);
        if (isActive) {
            setError('Não foi possível atualizar o catálogo. Verifique a ligação e tente novamente.');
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

  return { products, loading, error };
};
