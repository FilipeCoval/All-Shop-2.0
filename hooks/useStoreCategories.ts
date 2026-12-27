import { useState, useEffect } from 'react';
import { modularDb } from '../services/firebaseConfig';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { Category } from '../types';
import { initialStoreCategories, validStoreCategories } from '../src/domain/initialStoreCategories';

export const useStoreCategories = (useInitialContent = false) => {
    const [categories, setCategories] = useState<Category[]>(() => useInitialContent ? initialStoreCategories() : []);
    const [loading, setLoading] = useState(!useInitialContent);

    useEffect(() => {
        const q = query(collection(modularDb, 'store_categories'), orderBy('order'));
        const unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
            // Do not replace verified initial categories with an older offline cache.
            if (useInitialContent && snapshot.metadata.fromCache) return;
            const updated = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Category));
            if (validStoreCategories(updated)) setCategories(updated);
            setLoading(false);
        }, (error) => {
            console.error('Error fetching categories:', error);
            setLoading(false);
        });
        return () => unsubscribe();
    }, [useInitialContent]);

    return { categories, loading };
};
